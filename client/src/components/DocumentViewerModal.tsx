import { X, Download, FileText } from 'lucide-react';
import type { PatientDocument } from '../types';

interface Props {
  doc: PatientDocument | null;
  onClose: () => void;
}

export function DocumentViewerModal({ doc, onClose }: Props) {
  if (!doc) return null;
  const fileUrl =
    doc.file_name.startsWith('http') || doc.file_name.startsWith('data:')
      ? doc.file_name
      : `/uploads/${doc.file_name}`;
  const isImage = doc.mime_type.startsWith('image/');
  const isPdf = doc.mime_type === 'application/pdf' || doc.original_name.toLowerCase().endsWith('.pdf');

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/70 p-4 backdrop-blur-xs">
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
          <div className="flex items-center gap-3">
            <div className="rounded-lg bg-teal-50 p-2 text-teal-700">
              <FileText className="h-5 w-5" />
            </div>
            <div>
              <h3 className="font-semibold text-slate-900">{doc.original_name}</h3>
              <p className="text-xs text-slate-500">
                {doc.category} • Uploaded by {doc.uploaded_by || 'Staff'} • {Math.round((doc.file_size || 0) / 1024)} KB
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <a
              href={fileUrl}
              download={doc.original_name}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              <Download className="h-4 w-4" />
              Download
            </a>
            <button
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-auto bg-slate-100 p-4 flex items-center justify-center min-h-[400px]">
          {isImage ? (
            <img src={fileUrl} alt={doc.original_name} className="max-h-[72vh] rounded-lg object-contain shadow" />
          ) : isPdf ? (
            <iframe src={fileUrl} title={doc.original_name} className="h-[72vh] w-full rounded-lg bg-white" />
          ) : (
            <div className="text-center p-8 bg-white rounded-xl border border-slate-200">
              <FileText className="mx-auto h-12 w-12 text-slate-400 mb-3" />
              <p className="text-sm text-slate-700 mb-3">Preview not available for this file type ({doc.mime_type}).</p>
              <a
                href={fileUrl}
                download={doc.original_name}
                className="btn-primary inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium"
              >
                <Download className="h-4 w-4" />
                Download File
              </a>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
