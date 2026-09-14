import { useCallback, useEffect, useState } from 'react';
import { Download, FileSpreadsheet, FileJson, RefreshCw, Trash2, ChevronDown, ChevronUp, Database } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { useToast } from '@/hooks/use-toast';
import { CALCULATOR_LOCI, POPULATION_GROUP_KEYS } from '@shared/hla';
import { deleteRecord, exportUrls, fetchRecords, type RecordWithEstimates } from '@/lib/cpra-api';

interface RecordsPanelProps {
  /** Bump to make the panel refetch (e.g. after a record was saved). */
  refreshKey: number;
}

const formatDate = (value: string | Date) =>
  new Date(value).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' });

const antigenSummary = (antigens: Record<string, string[]>) =>
  CALCULATOR_LOCI.filter((l) => antigens[l]?.length).map((l) => `${l}: ${antigens[l].join(', ')}`);

export function RecordsPanel({ refreshKey }: RecordsPanelProps) {
  const [records, setRecords] = useState<RecordWithEstimates[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<number | null>(null);
  const { toast } = useToast();

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchRecords(500);
      setRecords(data.records);
      setTotal(data.total);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load, refreshKey]);

  const handleDelete = async (record: RecordWithEstimates) => {
    try {
      await deleteRecord(record.id);
      setRecords((prev) => prev.filter((r) => r.id !== record.id));
      setTotal((t) => Math.max(0, t - 1));
      toast({ title: `Deleted record #${record.id}`, description: record.reference });
    } catch (err) {
      toast({ title: 'Could not delete record', description: (err as Error).message, variant: 'destructive' });
    }
  };

  return (
    <div className="space-y-6">
      <Card className="border-0 shadow-lg">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Download className="w-5 h-5 text-amber-600" />
            Download the data
          </CardTitle>
          <CardDescription>
            Every export is generated live from the database. Excel files keep antigen codes as text (CSV viewers may drop leading zeros).
          </CardDescription>
        </CardHeader>
        <CardContent className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <ExportLink href={exportUrls.recordsXlsx} icon={<FileSpreadsheet className="w-4 h-4" />} label="Saved records (Excel)" hint="Records + per-group estimates" testId="link-export-records-xlsx" />
          <ExportLink href={exportUrls.recordsCsv} icon={<Download className="w-4 h-4" />} label="Saved records (CSV)" hint="One row per record" testId="link-export-records-csv" />
          <ExportLink href={exportUrls.recordsJson} icon={<FileJson className="w-4 h-4" />} label="Saved records (JSON)" hint="Full detail incl. per-locus probabilities" testId="link-export-records-json" />
          <ExportLink href={exportUrls.workbook} icon={<FileSpreadsheet className="w-4 h-4" />} label="Complete workbook (Excel)" hint="Records, frequencies, donors, mapping, datasets" testId="link-export-workbook" emphasis />
          <ExportLink href={exportUrls.backup} icon={<FileJson className="w-4 h-4" />} label="Full backup (JSON)" hint="Every table, for re-import or analysis" testId="link-export-backup" />
        </CardContent>
      </Card>

      <Card className="border-0 shadow-lg">
        <CardHeader className="flex flex-row items-start justify-between gap-4 space-y-0">
          <div>
            <CardTitle className="flex items-center gap-2">
              <Database className="w-5 h-5 text-amber-600" />
              Saved CPRA records
            </CardTitle>
            <CardDescription>
              {total === 0 ? 'No records saved yet — calculate a CPRA and use "Save record".' : `${total.toLocaleString()} record${total === 1 ? '' : 's'} stored${total > records.length ? ` (showing the latest ${records.length})` : ''}`}
            </CardDescription>
          </div>
          <Button variant="outline" size="sm" onClick={load} disabled={loading} data-testid="button-refresh-records">
            <RefreshCw className={`w-4 h-4 mr-2 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
        </CardHeader>
        <CardContent>
          {error && (
            <div className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800" role="alert">
              Could not load records: {error}
            </div>
          )}
          {!error && loading && records.length === 0 && <p className="text-sm text-gray-500">Loading records…</p>}
          {!error && !loading && records.length === 0 && (
            <div className="text-center py-10 text-gray-500">
              <Database className="w-10 h-10 mx-auto mb-3 opacity-40" />
              <p>Saved estimates will appear here.</p>
            </div>
          )}
          {records.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full text-sm" data-testid="table-records">
                <thead>
                  <tr className="border-b text-left text-xs uppercase tracking-wide text-gray-500">
                    <th className="py-2 pr-3">#</th>
                    <th className="py-2 pr-3">Reference</th>
                    <th className="py-2 pr-3">Saved</th>
                    <th className="py-2 pr-3">Group</th>
                    <th className="py-2 pr-3 text-right">Antigens</th>
                    <th className="py-2 pr-3 text-right">CPRA</th>
                    {POPULATION_GROUP_KEYS.map((g) => (
                      <th key={g} className="py-2 pr-3 text-right hidden xl:table-cell">{g}</th>
                    ))}
                    <th className="py-2 pr-3">Dataset</th>
                    <th className="py-2"></th>
                  </tr>
                </thead>
                <tbody>
                  {records.map((r) => {
                    const isOpen = expanded === r.id;
                    return (
                      <RecordRows
                        key={r.id}
                        record={r}
                        isOpen={isOpen}
                        onToggle={() => setExpanded(isOpen ? null : r.id)}
                        onDelete={() => handleDelete(r)}
                      />
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function RecordRows({ record: r, isOpen, onToggle, onDelete }: { record: RecordWithEstimates; isOpen: boolean; onToggle: () => void; onDelete: () => void }) {
  const estimateFor = (g: string) => r.estimates.find((e) => e.populationGroup === g);
  return (
    <>
      <tr className="border-b hover:bg-amber-50/40" data-testid={`row-record-${r.id}`}>
        <td className="py-2 pr-3 text-gray-500">{r.id}</td>
        <td className="py-2 pr-3 font-medium text-gray-900">{r.reference}</td>
        <td className="py-2 pr-3 whitespace-nowrap text-gray-600">{formatDate(r.createdAt)}</td>
        <td className="py-2 pr-3 text-gray-600">{r.patientGroup ?? '—'}</td>
        <td className="py-2 pr-3 text-right">{r.antigenCount}</td>
        <td className="py-2 pr-3 text-right font-bold text-purple-700">{r.cpra.toFixed(2)}%</td>
        {POPULATION_GROUP_KEYS.map((g) => (
          <td key={g} className="py-2 pr-3 text-right hidden xl:table-cell text-gray-700">
            {estimateFor(g) ? `${estimateFor(g)!.cpra.toFixed(1)}%` : '—'}
          </td>
        ))}
        <td className="py-2 pr-3 text-gray-600 max-w-[14rem] truncate" title={r.datasetName}>{r.datasetName}</td>
        <td className="py-2 whitespace-nowrap">
          <Button variant="ghost" size="sm" onClick={onToggle} aria-expanded={isOpen} data-testid={`button-expand-record-${r.id}`}>
            {isOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </Button>
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button variant="ghost" size="sm" className="text-red-600 hover:text-red-700" aria-label={`Delete record ${r.id}`} data-testid={`button-delete-record-${r.id}`}>
                <Trash2 className="w-4 h-4" />
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Delete record #{r.id}?</AlertDialogTitle>
                <AlertDialogDescription>
                  "{r.reference}" (CPRA {r.cpra.toFixed(2)}%) will be removed from the database permanently.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction onClick={onDelete} className="bg-red-600 hover:bg-red-700">Delete</AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </td>
      </tr>
      {isOpen && (
        <tr className="border-b bg-gray-50/70">
          <td colSpan={8 + POPULATION_GROUP_KEYS.length} className="p-4">
            <div className="grid md:grid-cols-2 gap-4 text-sm">
              <div>
                <p className="font-medium text-gray-900 mb-1">Unacceptable antigens</p>
                <ul className="space-y-0.5 text-gray-700">
                  {antigenSummary(r.unacceptableAntigens).map((line) => <li key={line}>{line}</li>)}
                </ul>
                {r.uncoveredAntigens.length > 0 && (
                  <p className="mt-2 text-xs text-amber-800">
                    No frequency data in the dataset for: {r.uncoveredAntigens.join(', ')} (contributed 0).
                  </p>
                )}
              </div>
              <div>
                <p className="font-medium text-gray-900 mb-1">Weights and per-group CPRA</p>
                <ul className="space-y-0.5 text-gray-700">
                  {POPULATION_GROUP_KEYS.map((g) => (
                    <li key={g} className="flex justify-between gap-4">
                      <span>{g}</span>
                      <span>
                        w = {(r.ethnicWeights[g] ?? 0).toFixed(2)} · CPRA {estimateFor(g) ? `${estimateFor(g)!.cpra.toFixed(2)}%` : '—'}
                      </span>
                    </li>
                  ))}
                </ul>
                {r.notes && <p className="mt-2 text-gray-700"><span className="font-medium">Notes:</span> {r.notes}</p>}
                <p className="mt-2 text-xs text-gray-500">Dataset: {r.datasetName}{r.datasetId ? ` (#${r.datasetId})` : ''}</p>
              </div>
            </div>
          </td>
        </tr>
      )}
    </>
  );
}

function ExportLink({ href, icon, label, hint, testId, emphasis }: { href: string; icon: React.ReactNode; label: string; hint: string; testId: string; emphasis?: boolean }) {
  return (
    <a
      href={href}
      download
      data-testid={testId}
      className={`flex items-start gap-3 rounded-lg border p-3 transition-colors hover:bg-amber-50 ${emphasis ? 'border-amber-300 bg-amber-50/60' : 'border-gray-200 bg-white'}`}
    >
      <span className="mt-0.5 text-amber-700">{icon}</span>
      <span>
        <span className="block text-sm font-medium text-gray-900">{label}</span>
        <span className="block text-xs text-gray-500">{hint}</span>
      </span>
      {emphasis && <Badge variant="outline" className="ml-auto border-amber-300 text-amber-800">All data</Badge>}
    </a>
  );
}
