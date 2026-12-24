"use client";

import { useState, useCallback } from "react";
import { MoreVertical, DollarSign, Calendar, User, TrendingUp, AlertCircle, Plus, ChevronLeft, ChevronRight } from "lucide-react";
import {
  UiBox, UiButton, UiIconButton, UiText, UiBadge, UiH4, UiModal,
  UiInput, UiSelect, UiTextarea, UiH3, UiForm,
} from "@/components/product-ui";
import { Opportunity, OpportunityStage, PipelineStage } from "@/lib/crm-api";
import { format } from "date-fns";
import { cn } from "@/lib/utils";

interface OpportunityKanbanProps {
  opportunities: Opportunity[];
  stages: PipelineStage[];
  pipelines: Array<{ id: string; name: string }>;
  selectedPipelineId: string | null;
  onPipelineChange: (id: string) => void;
  onStageChange: (opportunityId: string, newStage: OpportunityStage) => Promise<void>;
  onEdit: (opportunity: Opportunity) => void;
  onDelete: (opportunity: Opportunity) => void;
  onCreate: (data: { name: string; company: string; stage: OpportunityStage; value?: number; pipeline?: string }) => Promise<void>;
  loading?: boolean;
}

const STAGE_ORDER: OpportunityStage[] = ['NEW', 'DISCOVERY', 'REQUIREMENTS', 'PROPOSAL', 'NEGOTIATION', 'WON', 'LOST'];

const STAGE_COLORS: Record<OpportunityStage, string> = {
  NEW: '#3B82F6',
  DISCOVERY: '#8B5CF6',
  REQUIREMENTS: '#06B6D4',
  PROPOSAL: '#F59E0B',
  NEGOTIATION: '#EF4444',
  WON: '#10B981',
  LOST: '#6B7280',
};

const STAGE_ICONS: Record<OpportunityStage, React.ReactNode> = {
  NEW: <TrendingUp size={16} />,
  DISCOVERY: <AlertCircle size={16} />,
  REQUIREMENTS: <DollarSign size={16} />,
  PROPOSAL: <Calendar size={16} />,
  NEGOTIATION: <User size={16} />,
  WON: <CheckCircle size={16} />,
  LOST: <XCircle size={16} />,
};

import { CheckCircle, XCircle } from "lucide-react";

interface KanbanColumnProps {
  stage: PipelineStage;
  opportunities: Opportunity[];
  onDrop: (opportunityId: string) => void;
  onCardClick: (opportunity: Opportunity) => void;
}

function KanbanColumn({ stage, opportunities, onDrop, onCardClick }: KanbanColumnProps) {
  const totalValue = opportunities.reduce((sum, o) => sum + parseFloat(o.value), 0);

  return (
    <UiBox
      sx={{
        minWidth: 300,
        maxWidth: 300,
        display: 'flex',
        flexDirection: 'column',
        bg: 'background.default',
        borderRadius: 2,
        border: '1px solid',
        borderColor: 'divider',
        overflow: 'hidden',
      }}
      data-stage={stage.name}
    >
      {/* Column Header */}
      <UiBox
        sx={{
          p: 2,
          bg: stage.color + '15',
          borderBottom: '1px solid',
          borderColor: 'divider',
        }}
      >
        <UiBox sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 1 }}>
          <UiH4 sx={{ display: 'flex', alignItems: 'center', gap: 1, color: stage.color }}>
            <span
              style={{
                width: 8,
                height: 8,
                borderRadius: '50%',
                backgroundColor: stage.color,
              }}
            />
            {stage.name}
          </UiH4>
          {stage.is_won && <UiBadge variant="success" size="small">Won</UiBadge>}
          {stage.is_lost && <UiBadge variant="error" size="small">Lost</UiBadge>}
        </UiBox>
        <UiBox sx={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: 'text.secondary' }}>
          <span>{opportunities.length} deals</span>
          <span>₹{totalValue.toLocaleString('en-IN', { maximumFractionDigits: 0 })}</span>
        </UiBox>
        <UiBox sx={{ mt: 1, height: 3, borderRadius: 2, bg: stage.color, opacity: 0.2 }} />
      </UiBox>

      {/* Cards */}
      <UiBox
        sx={{
          flex: 1,
          p: 1,
          overflowY: 'auto',
          minHeight: 400,
        }}
        onDragOver={(e) => {
          e.preventDefault();
          e.currentTarget.classList.add('drag-over');
        }}
        onDragLeave={(e) => {
          e.currentTarget.classList.remove('drag-over');
        }}
        onDrop={(e) => {
          e.preventDefault();
          e.currentTarget.classList.remove('drag-over');
          const id = e.dataTransfer.getData('text/plain');
          if (id) onDrop(id);
        }}
      >
        {opportunities.length === 0 && (
          <UiBox
            sx={{
              textAlign: 'center',
              py: 4,
              color: 'text.secondary',
              border: '2px dashed',
              borderColor: 'divider',
              borderRadius: 1,
              mx: 1,
            }}
          >
            Drop deals here
          </UiBox>
        )}
        {opportunities.map(opp => (
          <OpportunityCard
            key={opp.id}
            opportunity={opp}
            stageColor={stage.color}
            onClick={() => onCardClick(opp)}
            onDragStart={(e) => {
              e.dataTransfer.setData('text/plain', opp.id);
              e.currentTarget.classList.add('dragging');
            }}
            onDragEnd={(e) => {
              e.currentTarget.classList.remove('dragging');
            }}
          />
        ))}
      </UiBox>

      {/* Add button */}
      <UiBox sx={{ p: 1, borderTop: '1px solid', borderColor: 'divider' }}>
        <UiButton
          variant="outlined"
          fullWidth
          size="small"
          startIcon={<Plus size={14} />}
          onClick={() => onCardClick({ id: '', name: '', company: '', stage: stage.name as OpportunityStage, value: '0', probability: stage.probability, expected_close: null, owner: null, description: '', service_required: '', competitor_info: '', loss_reason: '', weighted_value: '0', pipeline: '', tags: [], created_at: '', updated_at: '' })}
        >
          Add deal
        </UiButton>
      </UiBox>
    </UiBox>
  );
}

interface OpportunityCardProps {
  opportunity: Opportunity;
  stageColor: string;
  onClick: () => void;
  onDragStart: (e: React.DragEvent) => void;
  onDragEnd: (e: React.DragEvent) => void;
}

function OpportunityCard({ opportunity, stageColor, onClick, onDragStart, onDragEnd }: OpportunityCardProps) {
  const isPlaceholder = !opportunity.id;

  if (isPlaceholder) return null;

  return (
    <UiBox
      draggable={true}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      onClick={onClick}
      sx={{
        mb: 1,
        p: 1.5,
        bg: 'background.paper',
        border: '1px solid',
        borderColor: 'divider',
        borderRadius: 1,
        cursor: 'pointer',
        transition: 'box-shadow 0.2s, transform 0.2s',
        '&:hover': {
          boxShadow: '0 4px 12px rgba(0,0,0,0.1)',
          transform: 'translateY(-2px)',
        },
        '&.dragging': {
          opacity: 0.5,
          transform: 'rotate(2deg)',
        },
        '&.drag-over': {
          borderColor: stageColor,
          bg: stageColor + '10',
        },
      }}
    >
      <UiBox sx={{ display: 'flex', justifyContent: 'space-between', mb: 1 }}>
        <UiText variant="body2" weight="medium" sx={{ flex: 1, minWidth: 0 }}>
          {opportunity.name}
        </UiText>
        <UiBox sx={{ display: 'flex', gap: 0.5 }}>
          <UiBadge variant="outlined" size="small" className={cn('bg-white', `border-${stageColor}`)}>
            ₹{parseFloat(opportunity.value).toLocaleString('en-IN', { maximumFractionDigits: 0 })}
          </UiBadge>
          <UiIconButton size="small" aria-label="More options">
            <MoreVertical size={16} />
          </UiIconButton>
        </UiBox>
      </UiBox>

      <UiBox sx={{ display: 'flex', flexDirection: 'column', gap: 0.5, fontSize: 12, color: 'text.secondary' }}>
        <UiBox sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
          <DollarSign size={14} />
          <span>Weighted: ₹{parseFloat(opportunity.weighted_value).toLocaleString('en-IN', { maximumFractionDigits: 0 })}</span>
        </UiBox>
        {opportunity.expected_close && (
          <UiBox sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
            <Calendar size={14} />
            <span>Close: {format(new Date(opportunity.expected_close), 'MMM d')}</span>
          </UiBox>
        )}
        {opportunity.probability > 0 && (
          <UiBox sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
            <TrendingUp size={14} />
            <span>{opportunity.probability}% probability</span>
          </UiBox>
        )}
        {opportunity.owner_name && (
          <UiBox sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
            <User size={14} />
            <span>{opportunity.owner_name}</span>
          </UiBox>
        )}
      </UiBox>
    </UiBox>
  );
}

export function OpportunityKanban({
  opportunities,
  stages,
  pipelines,
  selectedPipelineId,
  onPipelineChange,
  onStageChange,
  onEdit,
  onDelete,
  onCreate,
  loading = false,
}: OpportunityKanbanProps) {
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [createForm, setCreateForm] = useState({
    name: '',
    company: '',
    stage: 'NEW' as OpportunityStage,
    value: '',
    pipeline: selectedPipelineId || '',
  });
  const [createLoading, setCreateLoading] = useState(false);

  // Filter opportunities by selected pipeline
  const filteredOpportunities = selectedPipelineId
    ? opportunities.filter(o => o.pipeline === selectedPipelineId)
    : opportunities;

  // Filter stages by selected pipeline
  const filteredStages = selectedPipelineId
    ? stages.filter(s => s.pipeline === selectedPipelineId).sort((a, b) => a.order - b.order)
    : stages.sort((a, b) => a.order - b.order);

  // Group opportunities by stage
  const opportunitiesByStage = useMemo(() => {
    const grouped: Record<string, Opportunity[]> = {};
    filteredStages.forEach(s => {
      grouped[s.name] = [];
    });
    filteredOpportunities.forEach(opp => {
      if (grouped[opp.stage]) {
        grouped[opp.stage].push(opp);
      }
    });
    return grouped;
  }, [filteredOpportunities, filteredStages]);

  const handleCardClick = (opportunity: Opportunity) => {
    if (!opportunity.id) {
      // Add new deal
      setCreateForm(prev => ({ ...prev, stage: opportunity.stage as OpportunityStage }));
      setCreateModalOpen(true);
    } else {
      onEdit(opportunity);
    }
  };

  const handleDrop = useCallback(async (opportunityId: string, targetStage: OpportunityStage) => {
    const opp = filteredOpportunities.find(o => o.id === opportunityId);
    if (opp && opp.stage !== targetStage) {
      await onStageChange(opportunityId, targetStage);
    }
  }, [filteredOpportunities, onStageChange]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!createForm.name || !createForm.company || !createForm.stage) return;

    setCreateLoading(true);
    try {
      await onCreate({
        name: createForm.name,
        company: createForm.company,
        stage: createForm.stage,
        value: parseFloat(createForm.value) || 0,
        pipeline: createForm.pipeline,
      });
      setCreateModalOpen(false);
      setCreateForm({ name: '', company: '', stage: 'NEW', value: '', pipeline: selectedPipelineId || '' });
    } catch (e) {
      console.error('Create failed:', e);
    } finally {
      setCreateLoading(false);
    }
  };

  return (
    <UiBox>
      {/* Pipeline Selector */}
      <UiBox sx={{ mb: 3, display: 'flex', alignItems: 'center', gap: 2, flexWrap: 'wrap' }}>
        <UiH4>Sales Pipeline</UiH4>
        <UiSelect
          value={selectedPipelineId || ''}
          onChange={(e) => onPipelineChange(e.target.value)}
          placeholder="All Pipelines"
          options={pipelines.map(p => ({ value: p.id, label: p.name }))}
          style={{ minWidth: 250 }}
        />
      </UiBox>

      {loading ? (
        <UiBox sx={{ display: 'flex', justifyContent: 'center', py: 8 }}>
          <UiText color="text.secondary">Loading pipeline…</UiText>
        </UiBox>
      ) : (
        <UiBox
          sx={{
            display: 'flex',
            gap: 2,
            overflowX: 'auto',
            pb: 4,
            minHeight: 500,
          }}
        >
          {filteredStages.map(stage => (
            <KanbanColumn
              key={stage.id}
              stage={stage}
              opportunities={opportunitiesByStage[stage.name] || []}
              onDrop={(id) => handleDrop(id, stage.name as OpportunityStage)}
              onCardClick={handleCardClick}
            />
          ))}
        </UiBox>
      )}

      {/* Create Deal Modal */}
      <UiModal open={createModalOpen} onClose={() => setCreateModalOpen(false)}>
        <UiForm onSubmit={handleCreate}>
          <UiH3>New Deal</UiH3>
          <UiBox sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', gap: 2, mb: 2 }}>
            <UiBox>
              <UiInput
                label="Deal Name *"
                placeholder="Acme Corp - Annual Contract"
                value={createForm.name}
                onChange={(e) => setCreateForm(prev => ({ ...prev, name: e.target.value }))}
                required
                autoFocus
              />
            </UiBox>
            <UiBox>
              <UiInput
                label="Company *"
                placeholder="Select or type company name"
                value={createForm.company}
                onChange={(e) => setCreateForm(prev => ({ ...prev, company: e.target.value }))}
                required
              />
            </UiBox>
            <UiBox>
              <UiSelect
                label="Stage"
                value={createForm.stage}
                onChange={(e) => setCreateForm(prev => ({ ...prev, stage: e.target.value as OpportunityStage }))}
                options={STAGE_ORDER.map(s => ({ value: s, label: s }))}
              />
            </UiBox>
            <UiBox>
              <UiInput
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
              <UiSelect
                label="Pipeline"
                value={createForm.pipeline}
                onChange={(e) => setCreateForm(prev => ({ ...prev, pipeline: e.target.value }))}
                options={pipelines.map(p => ({ value: p.id, label: p.name }))}
              />
            </UiBox>
          </UiBox>
          <UiBox sx={{ display: 'flex', gap: 2, justifyContent: 'flex-end' }}>
            <UiButton type="button" variant="outlined" onClick={(event) => { event.preventDefault(); event.stopPropagation(); setCreateModalOpen(false); }}>
              Cancel
            </UiButton>
            <UiButton type="submit" variant="contained" disabled={createLoading}>
              {createLoading ? 'Creating…' : 'Create Deal'}
            </UiButton>
          </UiBox>
        </UiForm>
      </UiModal>
    </UiBox>
  );
}

import { useMemo } from "react";
