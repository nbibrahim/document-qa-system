"""
Document upload and management endpoints.
"""

import os
import shutil
from fastapi import APIRouter, UploadFile, File, HTTPException
from typing import List, Dict, Any
from datetime import datetime

from api.models import Document
from api.services import (
    UnstructuredParser,
    ChunkBuilder,
    OpenAIEmbedder,
    UpstashVectorStore
)
from api.utils import config, app_logger

router = APIRouter(prefix="/api/documents", tags=["documents"])

# In-memory document store (for Phase 1)
# In production, this would be a database
document_store: Dict[str, Document] = {}


def validate_file(file: UploadFile) -> None:
    """
    Validate uploaded file.
    
    Raises:
        HTTPException: If file is invalid
    """
    # Check file extension
    filename = file.filename or ""
    file_ext = os.path.splitext(filename)[1].lower()
    
    if file_ext not in config.ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported file type. Only {', '.join(config.ALLOWED_EXTENSIONS)} allowed."
        )
    
    # Check file size (rough estimate from content_type if available)
    # Note: Actual size check would require reading the file
    # For now, we'll do a simple validation
    if not filename:
        raise HTTPException(
            status_code=400,
            detail="No filename provided"
        )


def get_file_type(filename: str) -> str:
    """Determine file type from extension."""
    ext = os.path.splitext(filename)[1].lower()
    
    if ext == ".pdf":
        return "pdf"
    elif ext in [".png", ".jpg", ".jpeg"]:
        return "image"
    elif ext == ".docx":
        return "docx"
    else:
        return "unknown"


@router.post("/upload")
async def upload_document(file: UploadFile = File(...)) -> Dict[str, Any]:
    """
    Upload and process a document.
    
    Workflow:
    1. Validate file
    2. Save temporarily
    3. Parse with Unstructured.io
    4. Build chunks
    5. Generate embeddings
    6. Store in vector DB
    7. Return document metadata
    """
    logger = app_logger
    logger.info(f"Received upload request for file: {file.filename}")
    
    # Validate file
    validate_file(file)
    
    # Create document record
    doc = Document(
        filename=file.filename or "unknown",
        file_type=get_file_type(file.filename or ""),
        status="processing"
    )
    document_store[doc.doc_id] = doc
    
    temp_file_path = None
    
    try:
        # Save file temporarily
        temp_dir = config.get_temp_upload_dir()
        temp_file_path = os.path.join(temp_dir, f"{doc.doc_id}_{file.filename}")
        
        with open(temp_file_path, "wb") as buffer:
            shutil.copyfileobj(file.file, buffer)
        
        logger.info(f"Saved file temporarily to: {temp_file_path}")
        
        # Parse document
        parser = UnstructuredParser()
        elements = parser.parse(temp_file_path)
        
        if not elements:
            raise Exception("No content extracted from document")
        
        # Build chunks
        chunk_builder = ChunkBuilder()
        chunks = chunk_builder.build_chunks(
            elements=elements,
            doc_id=doc.doc_id,
            doc_name=doc.filename,
            parser=parser
        )
        
        if not chunks:
            raise Exception("No chunks created from document")
        
        # Update document with chunk count and page count
        doc.chunk_count = len(chunks)
        # Estimate page count from max page number in chunks
        doc.page_count = max((chunk.page for chunk in chunks), default=1)
        
        # Generate embeddings
        embedder = OpenAIEmbedder()
        chunk_texts = [chunk.text for chunk in chunks]
        embeddings = embedder.embed_batch(chunk_texts)
        
        # Store in vector DB
        vector_store = UpstashVectorStore()
        vector_store.upsert_chunks(chunks, embeddings)
        
        # Update document status
        doc.status = "indexed"
        document_store[doc.doc_id] = doc
        
        logger.info(
            f"Successfully indexed document {doc.filename}: "
            f"{doc.chunk_count} chunks, {doc.page_count} pages"
        )
        
        return {
            "doc_id": doc.doc_id,
            "filename": doc.filename,
            "page_count": doc.page_count,
            "chunk_count": doc.chunk_count,
            "status": doc.status,
            "uploaded_at": doc.uploaded_at.isoformat()
        }
    
    except Exception as e:
        logger.error(f"Error processing document: {e}")
        
        # Update document status to failed
        doc.status = "failed"
        doc.error_message = str(e)
        document_store[doc.doc_id] = doc
        
        raise HTTPException(
            status_code=500,
            detail=f"Failed to process document: {str(e)}"
        )
    
    finally:
        # Clean up temporary file
        if temp_file_path and os.path.exists(temp_file_path):
            try:
                os.remove(temp_file_path)
                logger.info(f"Cleaned up temporary file: {temp_file_path}")
            except Exception as e:
                logger.warning(f"Failed to delete temporary file: {e}")


@router.get("")
async def list_documents() -> Dict[str, List[Dict[str, Any]]]:
    """List all uploaded documents."""
    documents = []
    
    for doc in document_store.values():
        documents.append({
            "doc_id": doc.doc_id,
            "filename": doc.filename,
            "page_count": doc.page_count,
            "chunk_count": doc.chunk_count,
            "uploaded_at": doc.uploaded_at.isoformat(),
            "status": doc.status
        })
    
    # Sort by upload time (most recent first)
    documents.sort(key=lambda x: x["uploaded_at"], reverse=True)
    
    return {"documents": documents}


@router.delete("/{doc_id}")
async def delete_document(doc_id: str) -> Dict[str, str]:
    """Delete a specific document."""
    if doc_id not in document_store:
        raise HTTPException(status_code=404, detail="Document not found")
    
    doc = document_store[doc_id]
    
    try:
        # Delete from vector store
        vector_store = UpstashVectorStore()
        deleted_count = vector_store.delete_by_doc_id(doc_id)
        
        # Remove from in-memory store
        del document_store[doc_id]
        
        app_logger.info(f"Deleted document {doc.filename} (ID: {doc_id})")
        
        return {
            "message": f"Document {doc.filename} deleted successfully",
            "deleted_chunks": deleted_count
        }
    
    except Exception as e:
        app_logger.error(f"Error deleting document: {e}")
        raise HTTPException(
            status_code=500,
            detail=f"Failed to delete document: {str(e)}"
        )


@router.delete("/clear")
async def clear_all_documents() -> Dict[str, Any]:
    """Clear all documents and reset the vector store."""
    try:
        # Reset vector store
        vector_store = UpstashVectorStore()
        vector_store.reset()
        
        # Get count before clearing
        deleted_count = len(document_store)
        
        # Clear in-memory store
        document_store.clear()
        
        app_logger.warning("All documents cleared from the system")
        
        return {
            "message": "All documents and embeddings cleared",
            "deleted_count": deleted_count
        }
    
    except Exception as e:
        app_logger.error(f"Error clearing documents: {e}")
        raise HTTPException(
            status_code=500,
            detail=f"Failed to clear documents: {str(e)}"
        )

