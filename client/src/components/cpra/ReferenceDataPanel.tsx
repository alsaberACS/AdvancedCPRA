import { useCallback, useEffect, useRef, useState } from 'react';
import { Upload, Database, CheckCircle2, RefreshCw, Trash2, FileSpreadsheet, Download, AlertTriangle, Users } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { useToast } from '@/hooks/use-toast';
import { CALCULATOR_LOCI, POPULATION_GROUP_KEYS } from '@shared/hla';
import {
  activateDataset, deleteDataset, deleteDonorBatch, deriveDataset, exportUrls, fetchDatasets, fetchDonorSummary,
  saveNationalityMappings, uploadSpreadsheet,
  type DatasetSummary, type DonorSummary, type UploadResult,
} from '@/lib/cpra-api';

interface ReferenceDataPanelProps {
  /** Called whenever the active dataset (or its contents) may have changed. */
  onDatasetChanged: () => void;
}

const formatDate = (value: string | Date) => new Date(value).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' });
const sourceLabel: Record<string, string> = { builtin: 'Built-in table', donor_typings: 'Derived from donors', frequency_table: 'Uploaded table' };
const UNMAPPED = '__unmapped__';

export function ReferenceDataPanel({ onDatasetChanged }: ReferenceDataPanelProps) {
  const [datasets, setDatasets] = useState<DatasetSummary[]>([]);
  const [donorSummary, setDonorSummary] = useState<DonorSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const { toast } = useToast();

  // Upload state
  const fileInput = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [activateAfterUpload, setActivateAfterUpload] = useState(true);
  const [uploadNotes, setUploadNotes] = useState('');
  const [uploadResult, setUploadResult] = useState<UploadResult | null>(null);

  // Mapping state
  const [mappingEdits, setMappingEdits] = useState<Record<string, string>>({});
  const [activateAfterDerive, setActivateAfterDerive] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [ds, donors] = await Promise.all([fetchDatasets(), fetchDonorSummary()]);
      setDatasets(ds.datasets);
      setDonorSummary(donors);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const run = async (key: string, action: () => Promise<void>) => {
    setBusy(key);
    try {
      await action();
    } catch (err) {
      toast({ title: 'Action failed', description: (err as Error).message, variant: 'destructive' });
    } finally {
      setBusy(null);
    }
  };

  const handleActivate = (d: DatasetSummary) =>
    run(`activate-${d.id}`, async () => {
      await activateDataset(d.id);
      toast({ title: 'Active dataset changed', description: `The calculator now uses "${d.name}".` });
      await load();
      onDatasetChanged();
    });

  const handleDeleteDataset = (d: DatasetSummary) =>
    run(`delete-${d.id}`, async () => {
      await deleteDataset(d.id);
      toast({ title: 'Dataset deleted', description: d.name });
      await load();
    });

  const handleUpload = () =>
    run('upload', async () => {
      if (!file) throw new Error('Choose a spreadsheet first.');
      const result = await uploadSpreadsheet(file, { activate: activateAfterUpload, notes: uploadNotes.trim() || undefined });
      setUploadResult(result);
      setFile(null);
      setUploadNotes('');
      if (fileInput.current) fileInput.current.value = '';
      toast({
        title: result.kind === 'donor_typings' ? `Imported ${result.batch?.donorCount.toLocaleString()} donors` : `Imported ${result.frequencyRows} frequency rows`,
        description: `Created dataset "${result.dataset.name}"${result.dataset.isActive ? ' — now active' : ''}.`,
      });
      await load();
      if (result.dataset.isActive) onDatasetChanged();
    });

  const handleDeleteBatch = (id: number, label: string) =>
    run(`batch-${id}`, async () => {
      await deleteDonorBatch(id);
      toast({ title: 'Donor batch removed', description: `${label}. Recompute the frequencies to update the active dataset.` });
      await load();
    });

  const handleSaveMapping = () =>
    run('mapping', async () => {
      const mappings = Object.entries(mappingEdits)
        .filter(([, group]) => group !== UNMAPPED)
        .map(([nationality, populationGroup]) => ({ nationality, populationGroup }));
      if (mappings.length === 0) throw new Error('No mapping changes to save.');
      await saveNationalityMappings(mappings);
      setMappingEdits({});
      toast({ title: 'Mapping saved', description: 'Recompute the frequencies so the change reaches the calculator.' });
      await load();
    });

  const handleDerive = () =>
    run('derive', async () => {
      const { dataset, summary } = await deriveDataset(activateAfterDerive);
      toast({
        title: `Created "${dataset.name}"`,
        description: `${summary.includedDonors.toLocaleString()} donors included, ${summary.unmappedDonors} excluded${dataset.isActive ? ' — now active' : ''}.`,
      });
      await load();
      if (dataset.isActive) onDatasetChanged();
    });

  const active = datasets.find((d) => d.isActive) ?? null;
  const pendingEdits = Object.keys(mappingEdits).length;

  return (
    <div className="space-y-6" data-testid="reference-data-panel">
      {error && (
        <div className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800" role="alert">
          Could not load reference data: {error}
          <Button variant="link" size="sm" onClick={load} className="ml-2 h-auto p-0">Retry</Button>
        </div>
      )}

      {/* Active dataset */}
      <Card className="border-0 shadow-lg">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <CheckCircle2 className="w-5 h-5 text-emerald-600" />
            Frequency data used by the calculator
          </CardTitle>
          <CardDescription>
            The active dataset supplies every allele frequency in the Hardy-Weinberg calculation. Switch datasets below to compare.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {loading && !active && <p className="text-sm text-gray-500">Loading…</p>}
          {!loading && !active && (
            <p className="text-sm text-red-700">No dataset is active. Activate one of the datasets below.</p>
          )}
          {active && (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-lg font-semibold text-gray-900" data-testid="text-active-dataset">{active.name}</span>
                <Badge className="bg-emerald-100 text-emerald-800 hover:bg-emerald-100">Active</Badge>
                <Badge variant="outline">{sourceLabel[active.sourceType] ?? active.sourceType}</Badge>
              </div>
              {active.description && <p className="text-sm text-gray-600">{active.description}</p>}
              <div className="flex flex-wrap gap-x-6 gap-y-1 text-sm text-gray-700">
                {active.donorCount != null && <span><strong>{active.donorCount.toLocaleString()}</strong> donors</span>}
                <span><strong>{active.frequencyRows.toLocaleString()}</strong> frequency values</span>
                <span>Loci: {CALCULATOR_LOCI.filter((l) => active.lociCovered.includes(l)).join(', ')}</span>
              </div>
              <div className="flex flex-wrap gap-2 pt-1">
                <Button asChild variant="outline" size="sm">
                  <a href={exportUrls.frequenciesXlsx(active.id)} download data-testid="link-export-active-frequencies-xlsx"><FileSpreadsheet className="w-4 h-4 mr-2" />Frequencies (Excel)</a>
                </Button>
                <Button asChild variant="outline" size="sm">
                  <a href={exportUrls.frequenciesCsv(active.id)} download data-testid="link-export-active-frequencies-csv"><Download className="w-4 h-4 mr-2" />Frequencies (CSV)</a>
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Upload */}
      <Card className="border-0 shadow-lg">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Upload className="w-5 h-5 text-blue-600" />
            Add data
          </CardTitle>
          <CardDescription>
            Upload an Excel or CSV file. Two layouts are recognised automatically:
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <ul className="text-sm text-gray-700 space-y-1 list-disc pl-5">
            <li>
              <strong>Donor typings</strong> — one donor per row, a nationality column and two columns per locus
              (e.g. <code className="text-xs bg-gray-100 px-1 rounded">HLA A SET1</code>, <code className="text-xs bg-gray-100 px-1 rounded">HLA A SET2</code>, …).
              New donors are added to the registry and a fresh frequency dataset is derived from <em>all</em> stored donors.
              The donor export below has exactly this layout and can serve as a template.
            </li>
            <li>
              <strong>Frequency table</strong> — columns <code className="text-xs bg-gray-100 px-1 rounded">population_group, locus, antigen, frequency</code>
              (frequency as a proportion 0–1). Becomes a dataset of its own.
            </li>
          </ul>
          <div className="grid sm:grid-cols-[1fr_auto] gap-3 items-end">
            <div className="space-y-1.5">
              <Label htmlFor="upload-file">Spreadsheet (.xlsx, .xls, .csv)</Label>
              <Input
                id="upload-file"
                ref={fileInput}
                type="file"
                accept=".xlsx,.xls,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv"
                onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                data-testid="input-upload-file"
              />
            </div>
            <Button onClick={handleUpload} disabled={!file || busy === 'upload'} data-testid="button-upload">
              <Upload className="w-4 h-4 mr-2" />
              {busy === 'upload' ? 'Importing…' : 'Import'}
            </Button>
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="upload-notes">Notes (optional)</Label>
              <Input id="upload-notes" value={uploadNotes} onChange={(e) => setUploadNotes(e.target.value)} placeholder="e.g. Registry export, March 2026" maxLength={1000} />
            </div>
            <label className="flex items-center gap-2 text-sm text-gray-700 sm:pt-7">
              <Checkbox checked={activateAfterUpload} onCheckedChange={(v) => setActivateAfterUpload(v === true)} data-testid="checkbox-activate-upload" />
              Use the new dataset in the calculator right away
            </label>
          </div>
          {uploadResult && (
            <div className="rounded-lg border border-blue-200 bg-blue-50 p-4 text-sm space-y-2" data-testid="upload-result">
              <p className="font-medium text-blue-900">
                {uploadResult.kind === 'donor_typings'
                  ? `Donor typings imported: ${uploadResult.batch?.donorCount.toLocaleString()} donors added.`
                  : `Frequency table imported: ${uploadResult.frequencyRows} rows.`}
              </p>
              <p className="text-blue-900">New dataset: <strong>{uploadResult.dataset.name}</strong>{uploadResult.dataset.isActive ? ' (active)' : ''}</p>
              {uploadResult.summary && (
                <p className="text-blue-900">
                  Registry now covers {uploadResult.summary.includedDonors.toLocaleString()} donors
                  {uploadResult.summary.unmappedDonors > 0 && (
                    <> — <strong>{uploadResult.summary.unmappedDonors}</strong> excluded because their nationality is not mapped ({uploadResult.summary.unmappedNationalities.map((u) => `${u.nationality} ×${u.count}`).join(', ')}). Map them below and recompute.</>
                  )}
                </p>
              )}
              {uploadResult.detectedColumns && (
                <p className="text-xs text-blue-800">
                  Columns recognised: {uploadResult.detectedColumns.map((c) => `${c.header} → ${c.locus}`).join(', ')}
                </p>
              )}
              {uploadResult.warnings.map((w) => (
                <p key={w} className="flex items-start gap-2 text-amber-800"><AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />{w}</p>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Datasets */}
      <Card className="border-0 shadow-lg">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Database className="w-5 h-5 text-purple-600" />
            All frequency datasets
          </CardTitle>
          <CardDescription>Older snapshots are kept so every saved record can be traced back to the exact frequencies it used.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {datasets.map((d) => (
            <div key={d.id} className={`rounded-lg border p-3 flex flex-col md:flex-row md:items-center gap-3 ${d.isActive ? 'border-emerald-300 bg-emerald-50/50' : 'border-gray-200'}`} data-testid={`dataset-${d.id}`}>
              <div className="flex-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium text-gray-900">#{d.id} · {d.name}</span>
                  {d.isActive && <Badge className="bg-emerald-100 text-emerald-800 hover:bg-emerald-100">Active</Badge>}
                  <Badge variant="outline">{sourceLabel[d.sourceType] ?? d.sourceType}</Badge>
                </div>
                <p className="text-xs text-gray-500 mt-1">
                  {formatDate(d.createdAt)} · {d.frequencyRows.toLocaleString()} values
                  {d.donorCount != null && ` · ${d.donorCount.toLocaleString()} donors`}
                  {' · '}loci: {CALCULATOR_LOCI.filter((l) => d.lociCovered.includes(l)).join(', ') || '—'}
                </p>
              </div>
              <div className="flex flex-wrap gap-2 shrink-0">
                {!d.isActive && (
                  <Button size="sm" onClick={() => handleActivate(d)} disabled={busy !== null} data-testid={`button-activate-dataset-${d.id}`}>
                    Use in calculator
                  </Button>
                )}
                <Button asChild variant="outline" size="sm">
                  <a href={exportUrls.frequenciesXlsx(d.id)} download aria-label={`Download dataset ${d.id}`}><Download className="w-4 h-4" /></a>
                </Button>
                {!d.isActive && d.sourceType !== 'builtin' && (
                  <AlertDialog>
                    <AlertDialogTrigger asChild>
                      <Button variant="outline" size="sm" className="text-red-600" aria-label={`Delete dataset ${d.id}`} disabled={busy !== null} data-testid={`button-delete-dataset-${d.id}`}>
                        <Trash2 className="w-4 h-4" />
                      </Button>
                    </AlertDialogTrigger>
                    <AlertDialogContent>
                      <AlertDialogHeader>
                        <AlertDialogTitle>Delete dataset "{d.name}"?</AlertDialogTitle>
                        <AlertDialogDescription>
                          Its frequency values are removed permanently. Saved records that used it keep the dataset name but can no longer be linked to the values.
                        </AlertDialogDescription>
                      </AlertDialogHeader>
                      <AlertDialogFooter>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                        <AlertDialogAction onClick={() => handleDeleteDataset(d)} className="bg-red-600 hover:bg-red-700">Delete</AlertDialogAction>
                      </AlertDialogFooter>
                    </AlertDialogContent>
                  </AlertDialog>
                )}
              </div>
            </div>
          ))}
          {!loading && datasets.length === 0 && <p className="text-sm text-gray-500">No datasets yet.</p>}
        </CardContent>
      </Card>

      {/* Donor registry & mapping */}
      <Card className="border-0 shadow-lg">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Users className="w-5 h-5 text-teal-600" />
            Donor registry
          </CardTitle>
          <CardDescription>
            {donorSummary ? `${donorSummary.totalDonors.toLocaleString()} donors stored in ${donorSummary.batches.length} upload${donorSummary.batches.length === 1 ? '' : 's'}.` : 'Loading…'}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          {donorSummary && (
            <>
              <div className="flex flex-wrap gap-2">
                <Button asChild variant="outline" size="sm">
                  <a href={exportUrls.donorsXlsx} download data-testid="link-export-donors-xlsx"><FileSpreadsheet className="w-4 h-4 mr-2" />Donors (Excel)</a>
                </Button>
                <Button asChild variant="outline" size="sm">
                  <a href={exportUrls.donorsCsv} download data-testid="link-export-donors-csv"><Download className="w-4 h-4 mr-2" />Donors (CSV)</a>
                </Button>
              </div>

              <div>
                <p className="text-sm font-medium text-gray-900 mb-2">Donors typed per locus</p>
                <div className="flex flex-wrap gap-2">
                  {CALCULATOR_LOCI.map((locus) => {
                    const n = donorSummary.typedPerLocus.find((t) => t.locus === locus)?.donors ?? 0;
                    return (
                      <Badge key={locus} variant="outline" className={n === 0 ? 'text-gray-400' : ''}>
                        {locus}: {n.toLocaleString()}
                      </Badge>
                    );
                  })}
                </div>
                <p className="text-xs text-gray-500 mt-2">
                  DR51/DR52/DR53 counts are donors with the DRB5/DRB3/DRB4 gene present. Bw4/Bw6 are not part of the registry file.
                </p>
              </div>

              <div>
                <p className="text-sm font-medium text-gray-900 mb-2">Uploads</p>
                <ul className="space-y-1 text-sm">
                  {donorSummary.batches.map((b) => (
                    <li key={b.id} className="flex items-center justify-between gap-3 rounded border border-gray-200 px-3 py-2">
                      <span className="min-w-0 truncate">
                        <span className="font-medium text-gray-900">#{b.id} · {b.sourceFile}</span>
                        <span className="text-gray-500"> · {b.donorCount.toLocaleString()} donors · {formatDate(b.uploadedAt)}</span>
                        {b.notes && <span className="block text-xs text-gray-500 truncate">{b.notes}</span>}
                      </span>
                      <AlertDialog>
                        <AlertDialogTrigger asChild>
                          <Button variant="ghost" size="sm" className="text-red-600" aria-label={`Remove upload ${b.id}`} disabled={busy !== null}>
                            <Trash2 className="w-4 h-4" />
                          </Button>
                        </AlertDialogTrigger>
                        <AlertDialogContent>
                          <AlertDialogHeader>
                            <AlertDialogTitle>Remove upload #{b.id}?</AlertDialogTitle>
                            <AlertDialogDescription>
                              {b.donorCount.toLocaleString()} donors from "{b.sourceFile}" will be deleted. Existing datasets keep their values; recompute afterwards to build a dataset without these donors.
                            </AlertDialogDescription>
                          </AlertDialogHeader>
                          <AlertDialogFooter>
                            <AlertDialogCancel>Cancel</AlertDialogCancel>
                            <AlertDialogAction onClick={() => handleDeleteBatch(b.id, b.sourceFile)} className="bg-red-600 hover:bg-red-700">Remove</AlertDialogAction>
                          </AlertDialogFooter>
                        </AlertDialogContent>
                      </AlertDialog>
                    </li>
                  ))}
                </ul>
              </div>

              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                  <p className="text-sm font-medium text-gray-900">Nationality → population group</p>
                  <Button size="sm" variant="outline" onClick={handleSaveMapping} disabled={pendingEdits === 0 || busy !== null} data-testid="button-save-mapping">
                    Save mapping{pendingEdits > 0 ? ` (${pendingEdits})` : ''}
                  </Button>
                </div>
                <p className="text-xs text-gray-500 mb-3">
                  Donors whose nationality is not mapped are excluded from derived frequencies. Nationalities written exactly as a group name (e.g. "Kuwaiti") map automatically.
                </p>
                <div className="max-h-80 overflow-y-auto rounded border border-gray-200">
                  <table className="w-full text-sm" data-testid="table-nationality-mapping">
                    <thead className="sticky top-0 bg-gray-50">
                      <tr className="text-left text-xs uppercase tracking-wide text-gray-500">
                        <th className="px-3 py-2">Nationality code</th>
                        <th className="px-3 py-2 text-right">Donors</th>
                        <th className="px-3 py-2">Population group</th>
                      </tr>
                    </thead>
                    <tbody>
                      {donorSummary.nationalities.map((row) => {
                        const value = mappingEdits[row.nationality] ?? row.populationGroup ?? UNMAPPED;
                        const unmapped = value === UNMAPPED;
                        return (
                          <tr key={row.nationality || '(blank)'} className={`border-t ${unmapped && row.donorCount > 0 ? 'bg-amber-50' : ''}`}>
                            <td className="px-3 py-1.5 font-mono text-xs">{row.nationality || <span className="italic text-gray-500">(blank)</span>}</td>
                            <td className="px-3 py-1.5 text-right">{row.donorCount.toLocaleString()}</td>
                            <td className="px-3 py-1.5">
                              {row.nationality === '' ? (
                                <span className="text-xs text-gray-500">Cannot be mapped — no nationality recorded</span>
                              ) : (
                                <Select value={value} onValueChange={(v) => setMappingEdits((prev) => ({ ...prev, [row.nationality]: v }))}>
                                  <SelectTrigger className="h-8 w-48" data-testid={`select-mapping-${row.nationality}`}>
                                    <SelectValue />
                                  </SelectTrigger>
                                  <SelectContent>
                                    <SelectItem value={UNMAPPED}>— not mapped —</SelectItem>
                                    {POPULATION_GROUP_KEYS.map((g) => (
                                      <SelectItem key={g} value={g}>{g}</SelectItem>
                                    ))}
                                  </SelectContent>
                                </Select>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="rounded-lg border border-teal-200 bg-teal-50/60 p-4 flex flex-col sm:flex-row sm:items-center gap-3">
                <div className="flex-1">
                  <p className="text-sm font-medium text-gray-900">Recompute frequencies from all stored donors</p>
                  <p className="text-xs text-gray-600">Creates a new dataset snapshot using the current mapping. Use after editing the mapping or removing an upload.</p>
                  <label className="flex items-center gap-2 text-sm text-gray-700 mt-2">
                    <Checkbox checked={activateAfterDerive} onCheckedChange={(v) => setActivateAfterDerive(v === true)} />
                    Activate the new dataset
                  </label>
                </div>
                <Button onClick={handleDerive} disabled={busy !== null || donorSummary.totalDonors === 0} data-testid="button-derive">
                  <RefreshCw className={`w-4 h-4 mr-2 ${busy === 'derive' ? 'animate-spin' : ''}`} />
                  {busy === 'derive' ? 'Recomputing…' : 'Recompute'}
                </Button>
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
