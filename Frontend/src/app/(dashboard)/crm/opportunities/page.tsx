"use client";

import { useEffect, useState, useCallback } from "react";
import { Plus, Filter, Search, ChevronLeft, ChevronRight } from "lucide-react";
import {
  UiBox, UiButton, UiH1, UiText, UiInput, UiSelect, UiBadge,
  UiAlert, UiSkeleton, UiModal, UiH3, UiForm, UiInput as FormInput,
  UiTextarea, UiSelect as FormSelect,
} from "@/components/product-ui";
import { OpportunityKanban } from "../components/OpportunityKanban";
import { opportunitiesApi, pipelinesApi, companiesApi, Opportunity, OpportunityCreate, Pipeline } from "@/lib/crm-api";

export default function OpportunitiesPage() {
  const [opportunities, setOpportunities] = useState<Opportunity[]>([]);
  const [pipelines, setPipelines] = useState<Pipeline[]>([]);
  const [companies, setCompanies] = useState<Array<{ id: string; name: string }>>([]);
  const [selectedPipelineId, setSelectedPipelineId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [createForm, setCreateForm] = useState<OpportunityCreate>({
    name: '',
    company: '',
    stage: 'NEW',
    value: '',
    pipeline: '',
  });
  const [createLoading, setCreateLoading] = useState(false);

  const fetchData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [oppsRes, pipesRes, compsRes] = await Promise.all([
        opportunitiesApi.list(),
        pipelinesApi.list(),
        companiesApi.list({ page_size: 500 }),
      ]);
      setOpportunities(oppsRes.results);
      setPipelines(pipesRes);
      setCompanies(compsRes.results.map(c => ({ id: c.id, name: c.name })));
      
      // Set default pipeline
      const defaultPipeline = pipesRes.find(p => p.is_default);
      if (defaultPipeline && !selectedPipelineId) {
        setSelectedPipelineId(defaultPipeline.id);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load data');
    } finally {
      setLoading(false);
    }
  }, [selectedPipelineId]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const handleStageChange = async (opportunityId: string, newStage: string) => {
    try {
      await opportunitiesApi.changeStage(opportunityId, newStage);
      // Optimistic update
      setOpportunities(prev => prev.map(o => 
        o.id === opportunityId ? { ...o, stage: newStage } : o
      ));
    } catch (e) {
      alert(e instanceof Error ? e.message : 'Failed to change stage');
      fetchData(); // Revert on error
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!createForm.name || !createForm.company || !createForm.stage) return;

    setCreateLoading(true);
    try {
      await opportunitiesApi.create({
        ...createForm,
        value: parseFloat(createForm.value) || 0,
        probability: 10,
      });
      setShowCreateForm(false);
      setCreateForm({ name: '', company: '', stage: 'NEW', value: '', pipeline: selectedPipelineId || '' });
      fetchData();
    } catch (e) {
      alert(e instanceof Error ? e.message : 'Failed to create opportunity');
    } finally {
      setCreateLoading(false);
    }
  };

  const handleCancelCreate = () => {
    setShowCreateForm(false);
    setCreateForm({ name: '', company: '', stage: 'NEW', value: '', pipeline: selectedPipelineId || '' });
  };

  const handleEdit = (opportunity: Opportunity) => {
    // Navigate to detail page or open edit modal
    console.log('Edit opportunity:', opportunity);
  };

  const handleDelete = async (opportunity: Opportunity) => {
    if (!window.confirm(`Delete ${opportunity.name}?`)) return;
    try {
      await opportunitiesApi.delete(opportunity.id);
      fetchData();
    } catch (e) {
      alert(e instanceof Error ? e.message : 'Failed to delete opportunity');
    }
  };

  if (loading) {
    return (
      <UiBox className="w-full min-w-0 min-h-screen px-5 py-8">
        <UiSkeleton variant="rectangular" height={400} />
      </UiBox>
    );
  }

  return (
    <UiBox className="w-full min-w-0 min-h-screen px-5 py-8">
      {/* Header */}
      <UiBox sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 2, flexWrap: 'wrap', mb: 4 }}>
        <UiBox>
          <UiH1>Opportunities</UiH1>
          <UiText variant="body1" color="text.secondary">
            Visual sales pipeline management
          </UiText>
        </UiBox>
        <UiBox sx={{ display: 'flex', gap: 2, alignItems: 'center', flexWrap: 'wrap' }}>
          <UiSelect
            value={selectedPipelineId || ''}
            onChange={(e) => setSelectedPipelineId(e.target.value || null)}
            placeholder="All Pipelines"
            options={pipelines.map(p => ({ value: p.id, label: p.name }))}
            style={{ minWidth: 250 }}
          />
          <UiButton
            variant="contained"
            startIcon={<Plus size={16} />}
            onClick={() => { 
              setCreateForm(prev => ({ ...prev, pipeline: selectedPipelineId || '', stage: 'NEW' }));
              setShowCreateForm(true); 
            }}
          >
            Add Deal
          </UiButton>
        </UiBox>
      </UiBox>

      {error && <UiAlert className="rose" sx={{ mb: 4 }}>{error}</UiAlert>}

      {/* Kanban Board */}
      <OpportunityKanban
        opportunities={opportunities}
        stages={pipelines.flatMap(p => p.stages || [])}
        pipelines={pipelines}
        selectedPipelineId={selectedPipelineId}
        onPipelineChange={setSelectedPipelineId}
        onStageChange={handleStageChange}
        onEdit={handleEdit}
        onDelete={handleDelete}
        onCreate={handleCreate}
        loading={loading}
      />

      {/* Create Deal Modal */}
      {showCreateForm && (
        <UiBox
          sx={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            bg: 'rgba(0,0,0,0.5)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1300,
            p: 2,
            overflow: 'auto',
          }}
          onClick={(e) => { if (e.target === e.currentTarget) handleCancelCreate(); }}
        >
          <UiBox sx={{ width: '100%', maxWidth: 500, maxHeight: '90vh', overflow: 'auto', bg: 'background.paper', borderRadius: 2, p: 3 }}>
            <UiForm onSubmit={handleCreate}>
              <UiH3>New Deal</UiH3>
              <UiBox sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', gap: 2, mb: 2 }}>
                <UiBox>
                  <FormInput
                    label="Deal Name *"
                    placeholder="Acme Corp - Annual Contract"
                    value={createForm.name}
                    onChange={(e) => setCreateForm(prev => ({ ...prev, name: e.target.value }))}
                    required
                    autoFocus
                  />
                </UiBox>
                <UiBox>
                  <FormSelect
                    label="Company *"
                    placeholder="Select company"
                    value={createForm.company}
                    onChange={(e) => setCreateForm(prev => ({ ...prev, company: e.target.value }))}
                    options={companies}
                    required
                  />
                </UiBox>
                <UiBox>
                  <FormSelect
                    label="Stage"
                    value={createForm.stage}
                    onChange={(e) => setCreateForm(prev => ({ ...prev, stage: e.target.value }))}
                    options={[
                      { value: 'NEW', label: 'New' },
                      { value: 'DISCOVERY', label: 'Discovery' },
                      { value: 'REQUIREMENTS', label: 'Requirements' },
                      { value: 'PROPOSAL', label: 'Proposal' },
                      { value: 'NEGOTIATION', label: 'Negotiation' },
                      { value: 'WON', label: 'Won' },
                      { value: 'LOST', label: 'Lost' },
                    ]}
                  />
                </UiBox>
                <UiBox>
                  <FormInput
                    type="number"
                    label="Deal Value"
                    placeholder="100000"
                    value={createForm.value}
                    onChange={(e) => setCreateForm(prev => ({ ...prev, value: e.target.value }))}
                    step="0.01"
                    min="0"
                  />
                </UiBox>
                <UiBox>
                  <FormSelect
                    label="Pipeline"
                    value={createForm.pipeline}
                    onChange={(e) => setCreateForm(prev => ({ ...prev, pipeline: e.target.value }))}
                    options={pipelines.map(p => ({ value: p.id, label: p.name }))}
                  />
                </UiBox>
                <UiBox>
                  <FormInput
                    label="Service Required"
                    placeholder="Transportation services"
                    value={createForm.service_required || ''}
                    onChange={(e) => setCreateForm(prev => ({ ...prev, service_required: e.target.value }))}
                  />
                </UiBox>
                <UiBox sx={{ gridColumn: '1 / -1' }}>
                  <FormInput
                    label="Competitor Info"
                    placeholder="Competitor details..."
                    value={createForm.competitor_info || ''}
                    onChange={(e) => setCreateForm(prev => ({ ...prev, competitor_info: e.target.value }))}
                  />
                </UiBox>
              </UiBox>
              <UiBox sx={{ display: 'flex', gap: 2, justifyContent: 'flex-end' }}>
                <UiButton type="button" variant="outlined" onClick={(event) => { event.preventDefault(); event.stopPropagation(); handleCancelCreate(); }}>
                  Cancel
                </UiButton>
                <UiButton type="submit" variant="contained" disabled={createLoading}>
                  {createLoading ? 'Creating…' : 'Create Deal'}
                </UiButton>
              </UiBox>
            </UiForm>
          </UiBox>
        </UiBox>
      )}
    </UiBox>
  );
}
