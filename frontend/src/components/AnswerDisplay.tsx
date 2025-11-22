"use client";

import CitationCard from "./CitationCard";

interface Citation {
  chunk_id: string;
  text: string;
  page: number;
  bbox: number[];
  doc_name: string;
  block_type: string;
}

interface AnswerDisplayProps {
  answer: string;
  citations: Citation[];
  queryTime?: number;
}

export default function AnswerDisplay({
  answer,
  citations,
  queryTime,
}: AnswerDisplayProps) {
  if (!answer) {
    return (
      <div className="text-center py-12 text-gray-500">
        <svg
          xmlns="http://www.w3.org/2000/svg"
          width="48"
          height="48"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="mx-auto mb-4 text-gray-400"
        >
          <circle cx="12" cy="12" r="10" />
          <path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" />
          <line x1="12" y1="17" x2="12.01" y2="17" />
        </svg>
        <p>No answer yet. Ask a question to get started.</p>
      </div>
    );
  }

  // Parse answer to highlight citation tags
  const renderAnswerWithCitations = () => {
    const parts = answer.split(/(\[chunk_\d+\])/g);
    
    return parts.map((part, idx) => {
      const citationMatch = part.match(/\[chunk_(\d+)\]/);
      
      if (citationMatch) {
        return (
          <span
            key={idx}
            className="inline-flex items-center px-1.5 py-0.5 mx-0.5 rounded text-xs font-medium bg-emerald-100 text-emerald-800 cursor-default"
          >
            {part}
          </span>
        );
      }
      
      return <span key={idx}>{part}</span>;
    });
  };

  return (
    <div className="space-y-6">
      {/* Answer */}
      <div className="bg-white border border-gray-200 rounded-lg p-6">
        <div className="flex items-start justify-between mb-4">
          <h3 className="text-lg font-semibold text-gray-900">Answer</h3>
          {queryTime && (
            <span className="text-xs text-gray-500">
              {(queryTime / 1000).toFixed(2)}s
            </span>
          )}
        </div>
        
        <div className="prose prose-sm max-w-none">
          <p className="text-gray-700 leading-relaxed whitespace-pre-wrap">
            {renderAnswerWithCitations()}
          </p>
        </div>
      </div>

      {/* Citations */}
      {citations.length > 0 && (
        <div>
          <h3 className="text-lg font-semibold text-gray-900 mb-3">
            Citations ({citations.length})
          </h3>
          
          <div className="space-y-3">
            {citations.map((citation, idx) => (
              <CitationCard key={idx} citation={citation} />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

