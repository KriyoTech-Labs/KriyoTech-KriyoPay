"use client";

import { useState, useRef } from "react";
import { Upload, Download, FileText, AlertCircle, CheckCircle, XCircle, Loader2 } from "lucide-react";
import { UiBox, UiButton, UiInput, UiText, UiAlert, UiBadge, UiH4, UiForm } from "@/components/product-ui";

interface ImportResult {
  created: number;
  errors: Array<{ row: number; error: string }>;
}

export function LeadImportExport({
  onImport,
  onExport,
  loading = false,
}: {
  onImport: (file: File) => Promise<ImportResult>;
  onExport: (filters?: Record<string, unknown>) => Promise<Blob>;
  loading?: boolean;
}) {
  const [importLoading, setImportLoading] = useState(false);
  const [exportLoading, setExportLoading] = useState(false);
  const [importResult, setImportResult] = useState<ImportResult | null>(null);
  const [importError, setImportError] = useState('');
  const [dragActive, setDragActive] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === 'dragenter' || e.type === 'dragover') {
      setDragActive(true);
    } else if (e.type === 'dragleave') {
      setDragActive(false);
    }
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);

    const files = e.dataTransfer.files;
    if (files.length > 0) {
      await handleFile(files[0]);
    }
  };

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      await handleFile(file);
      e.target.value = '';
    }
  };

  const handleFile = async (file: File) => {
    if (!file.name.endsWith('.csv')) {
      setImportError('Please select a CSV file');
      return;
    }

    setImportLoading(true);
    setImportError('');
    setImportResult(null);

    try {
      const result = await onImport(file);
      setImportResult(result);
      if (result.errors.length > 0) {
        setImportError(`${result.errors.length} row(s) had errors`);
      }
    } catch (e) {
      setImportError(e instanceof Error ? e.message : 'Import failed');
    } finally {
      setImportLoading(false);
    }
  };

  const handleExport = async () => {
    setExportLoading(true);
    try {
      const blob = await onExport();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `leads-export-${new Date().toISOString().split('T')[0]}.csv`;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);
    } catch (e) {
      alert(e instanceof Error ? e.message : 'Export failed');
    } finally {
      setExportLoading(false);
    }
  };

  const downloadTemplate = () => {
    const csv = `first_name,last_name,company_name,email,phone,website,industry,city,state,country,source,business_type,status,estimated_value,notes
John,Doe,Acme Corp,john@acme.com,+1234567890,https://acme.com,Manufacturing,Mumbai,Maharashtra,India,WEBSITE,Manufacturer,NEW,50000,Initial contact
Jane,Smith,Tech Inc,jane@tech.com,+1234567891,https://tech.com,Technology,Bangalore,Karnataka,India,LINKEDIN,Service Provider,CONTACTED,75000,Follow up scheduled`;
    
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'lead-import-template.csv';
    document.body.appendChild(a);
    a.click();
    window.URL.revokeObjectURL(url);
    document.body.removeChild(a);
  };

  return (
    <UiBox sx={{ display: 'flex', flexWrap: 'wrap', gap: 2, alignItems: 'flex-start' }}>
      {/* Import Section */}
      <UiBox 
        sx={{ 
          flex: 1, 
          minWidth: 300, 
          p: 3, 
          border: `2px ${dragActive ? 'solid' : 'dashed'}`, 
          borderColor: dragActive ? 'primary.main' : 'divider', 
          borderRadius: 2, 
          bg: dragActive ? 'action.hover' : 'transparent',
          transition: 'all 0.2s',
          cursor: 'pointer',
        }}
        onDragEnter={handleDrag}
        onDragLeave={handleDrag}
        onDragOver={handleDrag}
        onDrop={handleDrop}
        onClick={() => fileInputRef.current?.click()}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept=".csv"
          onChange={handleFileSelect}
          style={{ display: 'none' }}
        />
        <UiBox sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 1, textAlign: 'center' }}>
          <Upload size={32} color={dragActive ? 'primary.main' : 'text.secondary'} />
          <UiText variant="body1" weight="medium">
            Drag & drop CSV file or click to browse
          </UiText>
          <UiText variant="body2" color="text.secondary">
            Max 10MB • Columns: first_name, last_name, company_name, email, phone, etc.
          </UiText>
          <UiButton 
            variant="outlined" 
            size="small" 
            startIcon={<FileText size={16} />}
            onClick={downloadTemplate}
            disabled={importLoading}
          >
            Download Template
          </UiButton>
        </UiBox>

        {importLoading && (
          <UiBox sx={{ mt: 2, display: 'flex', alignItems: 'center', gap: 1, justifyContent: 'center' }}>
            <Loader2 size={20} className="animate-spin" color="primary.main" />
            <UiText variant="body2">Processing import…</UiText>
          </UiBox>
        )}

        {importError && !importLoading && (
          <UiAlert className="rose" sx={{ mt: 2 }}>
            <XCircle size={16} sx={{ mr: 1 }} />
            {importError}
          </UiAlert>
        )}

        {importResult && !importLoading && (
          <UiBox sx={{ mt: 2, p: 2, bg: 'success.light', borderRadius: 1 }}>
            <UiBox sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1 }}>
              <CheckCircle size={20} color="success.main" />
              <UiText variant="body1" weight="medium" color="success.main">
                Import Complete
              </UiText>
            </UiBox>
            <UiBox sx={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
              <UiBadge variant="success">
                <CheckCircle size={14} sx={{ mr: 0.5 }} />
                {importResult.created} created
              </UiBadge>
              {importResult.errors.length > 0 && (
                <UiBadge variant="warning">
                  <AlertCircle size={14} sx={{ mr: 0.5 }} />
                  {importResult.errors.length} errors
                </UiBadge>
              )}
            </UiBox>
            {importResult.errors.length > 0 && (
              <UiBox sx={{ mt: 2, maxHeight: 200, overflow: 'auto' }}>
                <UiText variant="caption" weight="medium" sx={{ mb: 1 }}>Errors:</UiText>
                {importResult.errors.slice(0, 10).map((err, i) => (
                  <UiText key={i} variant="caption" color="error" sx={{ display: 'block', fontFamily: 'monospace' }}>
                    Row {err.row}: {err.error}
                  </UiText>
                ))}
                {importResult.errors.length > 10 && (
                  <UiText variant="caption" color="text.secondary">
                    ... and {importResult.errors.length - 10} more errors
                  </UiText>
                )}
              </UiBox>
            )}
          </UiBox>
        )}
      </UiBox>

      {/* Export Section */}
      <UiBox sx={{ flex: 1, minWidth: 300, p: 3, border: '1px solid', borderColor: 'divider', borderRadius: 2 }}>
        <UiBox sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 1, textAlign: 'center' }}>
          <Download size={32} color="text.secondary" />
          <UiText variant="body1" weight="medium">
            Export Leads
          </UiText>
          <UiText variant="body2" color="text.secondary">
            Download all filtered leads as CSV
          </UiText>
          <UiButton 
            variant="contained" 
            startIcon={<Download size={16} />}
            onClick={handleExport}
            disabled={exportLoading}
            fullWidth
          >
            {exportLoading ? (
              <>
                <Loader2 size={16} className="animate-spin" sx={{ mr: 1 }} />
                Exporting…
              </>
            ) : (
              'Export to CSV'
            )}
          </UiButton>
        </UiBox>
      </UiBox>
    </UiBox>
  );
}