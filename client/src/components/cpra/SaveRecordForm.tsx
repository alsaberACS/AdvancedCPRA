import { useState } from 'react';
import { Save, Database } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useToast } from '@/hooks/use-toast';
import { POPULATION_GROUP_KEYS } from '@shared/hla';
import { saveRecord, type RecordWithEstimates } from '@/lib/cpra-api';

interface SaveRecordFormProps {
  /** Dataset the displayed estimate was computed with — the server recomputes with exactly this one. */
  datasetId: number;
  datasetName: string;
  unacceptableAntigens: Record<string, string[]>;
  ethnicWeights: Record<string, number>;
  displayedCpra: number;
  onSaved: (record: RecordWithEstimates) => void;
}

const NONE = '__none__';

export function SaveRecordForm({ datasetId, datasetName, unacceptableAntigens, ethnicWeights, displayedCpra, onSaved }: SaveRecordFormProps) {
  const [reference, setReference] = useState('');
  const [patientGroup, setPatientGroup] = useState<string>(NONE);
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [lastSaved, setLastSaved] = useState<RecordWithEstimates | null>(null);
  const { toast } = useToast();

  const handleSave = async () => {
    if (!reference.trim()) {
      toast({ title: 'Reference required', description: 'Enter a patient code or study reference before saving.', variant: 'destructive' });
      return;
    }
    setSaving(true);
    try {
      const { record } = await saveRecord({
        datasetId,
        reference: reference.trim(),
        patientGroup: patientGroup === NONE ? null : patientGroup,
        notes: notes.trim() || null,
        unacceptableAntigens,
        ethnicWeights,
      });
      setLastSaved(record);
      onSaved(record);
      // The server recomputes from the same immutable dataset, so any difference means a real problem.
      if (Math.abs(record.cpra - displayedCpra) > 0.005) {
        console.error(`Stored CPRA ${record.cpra} differs from displayed ${displayedCpra} for dataset #${datasetId}`);
      }
      toast({
        title: `Saved record #${record.id}`,
        description: `CPRA ${record.cpra.toFixed(2)}% stored with dataset "${record.datasetName}".`,
      });
      setReference('');
      setNotes('');
    } catch (err) {
      toast({ title: 'Could not save record', description: (err as Error).message, variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="border rounded-lg p-4 bg-amber-50/60 border-amber-200" data-testid="save-record-form">
      <h4 className="font-medium text-gray-900 mb-1 flex items-center gap-2">
        <Database className="w-4 h-4 text-amber-700" />
        Save this estimate to the database
      </h4>
      <p className="text-xs text-gray-600 mb-3">
        Stores the selected antigens, the weights, the dataset used ({datasetName}) and the resulting CPRA so it can be reviewed or exported later.
      </p>
      <div className="grid sm:grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label htmlFor="record-reference" className="text-sm">Reference *</Label>
          <Input
            id="record-reference"
            placeholder="e.g. patient code or study ID"
            value={reference}
            onChange={(e) => setReference(e.target.value)}
            maxLength={200}
            data-testid="input-record-reference"
          />
        </div>
        <div className="space-y-1.5">
          <Label className="text-sm">Patient group (optional)</Label>
          <Select value={patientGroup} onValueChange={setPatientGroup}>
            <SelectTrigger data-testid="select-record-group">
              <SelectValue placeholder="Not specified" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NONE}>Not specified</SelectItem>
              {POPULATION_GROUP_KEYS.map((g) => (
                <SelectItem key={g} value={g}>{g}</SelectItem>
              ))}
              <SelectItem value="Mixed">Mixed</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="sm:col-span-2 space-y-1.5">
          <Label htmlFor="record-notes" className="text-sm">Notes (optional)</Label>
          <Textarea
            id="record-notes"
            placeholder="Anything worth remembering about this estimate"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            rows={2}
            maxLength={2000}
            data-testid="input-record-notes"
          />
        </div>
      </div>
      <div className="flex items-center justify-between gap-3 mt-3">
        <span className="text-xs text-gray-500">
          {lastSaved ? `Last saved: #${lastSaved.id} (${lastSaved.reference})` : 'Nothing saved yet in this session'}
        </span>
        <Button onClick={handleSave} disabled={saving} className="bg-amber-600 hover:bg-amber-700" data-testid="button-save-record">
          <Save className="w-4 h-4 mr-2" />
          {saving ? 'Saving…' : 'Save record'}
        </Button>
      </div>
    </div>
  );
}
