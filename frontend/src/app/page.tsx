"use client";

import { useEffect, useState } from "react";
import UploadZone from "@/components/UploadZone";
import QuestionInput from "@/components/QuestionInput";
import AnswerDisplay from "@/components/AnswerDisplay";
import DocumentSidebar from "@/components/DocumentSidebar";

interface Document {
  doc_id: string;
  filename: string;
  page_count: number;
  chunk_count: number;
  uploaded_at: string;
  status: string;
}

interface Citation {
  chunk_id: string;
  text: string;
  page: number;
  bbox: number[];
  doc_name: string;
  block_type: string;
}

interface QueryResponse {
  answer: string;
  citations: Citation[];
  query_time_ms: number;
  retrieved_chunks: number;
}

export default function HomePage() {
  const [documents, setDocuments] = useState<Document[]>([]);
  const [isQuerying, setIsQuerying] = useState(false);
  const [answer, setAnswer] = useState("");
  const [citations, setCitations] = useState<Citation[]>([]);
  const [queryTime, setQueryTime] = useState<number | undefined>();

  // Fetch documents on mount
  useEffect(() => {
    fetchDocuments();
  }, []);

  const fetchDocuments = async () => {
    try {
      const response = await fetch("http://localhost:8000/api/documents");
      const data = await response.json();
      setDocuments(data.documents || []);
    } catch (error) {
      console.error("Error fetching documents:", error);
    }
  };

  const handleQuery = async (query: string) => {
    setIsQuerying(true);
    setAnswer("");
    setCitations([]);
    setQueryTime(undefined);

    try {
      const response = await fetch("http://localhost:8000/api/query", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ query }),
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.detail || "Query failed");
      }

      const data: QueryResponse = await response.json();
      setAnswer(data.answer);
      setCitations(data.citations);
      setQueryTime(data.query_time_ms);
    } catch (error: any) {
      setAnswer(`Error: ${error.message}`);
      setCitations([]);
    } finally {
      setIsQuerying(false);
    }
  };

  const handleClearAll = async () => {
    try {
      const response = await fetch(
        "http://localhost:8000/api/documents/clear",
        {
          method: "DELETE",
        }
      );

      if (response.ok) {
        setDocuments([]);
        setAnswer("");
        setCitations([]);
        setQueryTime(undefined);
      }
    } catch (error) {
      console.error("Error clearing documents:", error);
    }
  };

  return (
    <div className="flex h-screen bg-gray-50">
      {/* Sidebar */}
      <DocumentSidebar
        documents={documents}
        onRefresh={fetchDocuments}
        onClearAll={handleClearAll}
      />

      {/* Main Content */}
      <div className="flex-1 flex flex-col overflow-hidden">
        {/* Header */}
        <header className="bg-white border-b border-gray-200 px-8 py-6">
          <h1 className="text-2xl font-bold text-gray-900">
            Intelligent Document Q&A System
          </h1>
          <p className="text-sm text-gray-600 mt-1">
            Upload documents and ask questions. Powered by NLP and GPT-4.
          </p>
        </header>

        {/* Content Area */}
        <div className="flex-1 overflow-y-auto px-8 py-6">
          <div className="max-w-4xl mx-auto space-y-8">
            {/* Upload Zone */}
            {documents.length === 0 && (
              <div>
                <h2 className="text-lg font-semibold text-gray-900 mb-4">
                  Get Started
                </h2>
                <UploadZone onUploadComplete={fetchDocuments} />
              </div>
            )}

            {/* Question Input */}
            {documents.length > 0 && (
              <div>
                <QuestionInput onSubmit={handleQuery} isLoading={isQuerying} />
                
                {/* Also show upload zone when documents exist, but smaller */}
                <div className="mt-6">
                  <details className="group">
                    <summary className="cursor-pointer text-sm text-gray-600 hover:text-gray-900 flex items-center gap-2">
                      <svg
                        xmlns="http://www.w3.org/2000/svg"
                        width="16"
                        height="16"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        className="group-open:rotate-90 transition-transform"
                      >
                        <polyline points="9 18 15 12 9 6" />
                      </svg>
                      Upload another document
                    </summary>
                    <div className="mt-4">
                      <UploadZone onUploadComplete={fetchDocuments} />
                    </div>
                  </details>
                </div>
              </div>
            )}

            {/* Answer Display */}
            {(answer || isQuerying) && (
              <div>
                {isQuerying ? (
                  <div className="bg-white border border-gray-200 rounded-lg p-8 text-center">
                    <div className="flex flex-col items-center gap-4">
                      <svg
                        className="animate-spin h-10 w-10 text-emerald-500"
                        xmlns="http://www.w3.org/2000/svg"
                        fill="none"
                        viewBox="0 0 24 24"
                      >
                        <circle
                          className="opacity-25"
                          cx="12"
                          cy="12"
                          r="10"
                          stroke="currentColor"
                          strokeWidth="4"
                        />
                        <path
                          className="opacity-75"
                          fill="currentColor"
                          d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
                        />
                      </svg>
                      <p className="text-gray-600">
                        Processing your question...
                      </p>
                    </div>
                  </div>
                ) : (
                  <AnswerDisplay
                    answer={answer}
                    citations={citations}
                    queryTime={queryTime}
                  />
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
