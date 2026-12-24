"use client";

import { useEffect, useState } from "react";
import { Clock, Mail, Phone, User, TrendingUp, AlertCircle, CheckCircle, XCircle, MessageSquare, DollarSign } from "lucide-react";
import { UiBox, UiText, UiBadge, UiTabs, UiTabList, UiTab, UiTabPanel, UiSkeleton, UiH3, UiButton } from "@/components/product-ui";
import { format, formatDistanceToNow } from "date-fns";
import { dashboardApi, activitiesApi, tasksApi, communicationsApi } from "@/lib/crm-api";

interface RecentActivityProps {
  type?: 'all' | 'activity' | 'task' | 'communication' | 'opportunity';
  limit?: number;
}

const ACTIVITY_ICONS: Record<string, React.ReactNode> = {
  EMAIL_SENT: <Mail size={14} color="#3B82F6" />,
  EMAIL_RECEIVED: <Mail size={14} color="#10B981" />,
  EMAIL_OPENED: <Mail size={14} color="#8B5CF6" />,
  EMAIL_CLICKED: <Mail size={14} color="#F59E0B" />,
  EMAIL_REPLIED: <Mail size={14} color="#06B6D4" />,
  CALL_MADE: <Phone size={14} color="#16734A" />,
  CALL_RECEIVED: <Phone size={14} color="#059669" />,
  MEETING_SCHEDULED: <User size={14} color="#F59E0B" />,
  MEETING_HELD: <User size={14} color="#10B981" />,
  MEETING_CANCELLED: <User size={14} color="#EF4444" />,
  LINKEDIN_CONNECT: <MessageSquare size={14} color="#0A66C2" />,
  LINKEDIN_MESSAGE: <MessageSquare size={14} color="#0A66C2" />,
  WHATSAPP_SENT: <MessageSquare size={14} color="#25D366" />,
  WHATSAPP_RECEIVED: <MessageSquare size={14} color="#25D366" />,
  NOTE: <TrendingUp size={14} color="#6B7280" />,
  TASK_CREATED: <AlertCircle size={14} color="#F59E0B" />,
  TASK_COMPLETED: <CheckCircle size={14} color="#10B981" />,
  LEAD_CREATED: <TrendingUp size={14} color="#3B82F6" />,
  LEAD_CONVERTED: <CheckCircle size={14} color="#10B981" />,
  OPPORTUNITY_CREATED: <DollarSign size={14} color="#16734A" />,
  STAGE_CHANGED: <TrendingUp size={14} color="#8B5CF6" />,
  AI_RESEARCH: <AlertCircle size={14} color="#8B5CF6" />,
  AI_QUALIFICATION: <TrendingUp size={14} color="#F59E0B" />,
};

const ACTIVITY_COLORS: Record<string, string> = {
  EMAIL_SENT: 'bg-blue-50 text-blue-700',
  EMAIL_RECEIVED: 'bg-emerald-50 text-emerald-700',
  EMAIL_OPENED: 'bg-violet-50 text-violet-700',
  EMAIL_CLICKED: 'bg-amber-50 text-amber-700',
  EMAIL_REPLIED: 'bg-sky-50 text-sky-700',
  CALL_MADE: 'bg-green-50 text-green-700',
  CALL_RECEIVED: 'bg-emerald-50 text-emerald-700',
  MEETING_SCHEDULED: 'bg-amber-50 text-amber-700',
  MEETING_HELD: 'bg-emerald-50 text-emerald-700',
  MEETING_CANCELLED: 'bg-rose-50 text-rose-700',
  LINKEDIN_CONNECT: 'bg-blue-50 text-blue-700',
  LINKEDIN_MESSAGE: 'bg-blue-50 text-blue-700',
  WHATSAPP_SENT: 'bg-green-50 text-green-700',
  WHATSAPP_RECEIVED: 'bg-green-50 text-green-700',
  NOTE: 'bg-slate-50 text-slate-700',
  TASK_CREATED: 'bg-amber-50 text-amber-700',
  TASK_COMPLETED: 'bg-emerald-50 text-emerald-700',
  LEAD_CREATED: 'bg-blue-50 text-blue-700',
  LEAD_CONVERTED: 'bg-emerald-50 text-emerald-700',
  OPPORTUNITY_CREATED: 'bg-green-50 text-green-700',
  STAGE_CHANGED: 'bg-violet-50 text-violet-700',
  AI_RESEARCH: 'bg-violet-50 text-violet-700',
  AI_QUALIFICATION: 'bg-amber-50 text-amber-700',
};

export function RecentActivity({ type = 'all', limit = 10 }: RecentActivityProps) {
  const [activities, setActivities] = useState<Array<{
    id: string;
    kind: string;
    subject: string;
    details: string;
    created_by_name?: string;
    created_at: string;
    lead_name?: string;
    company_name?: string;
  }>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [activeTab, setActiveTab] = useState<'recent' | 'upcoming'>('recent');

  useEffect(() => {
    const fetchData = async () => {
      setLoading(true);
      setError('');
      try {
        if (type === 'all' || type === 'activity') {
          const res = await activitiesApi.list({ page_size: limit });
          const formatted = res.results.map(a => ({
            id: a.id,
            kind: a.kind,
            subject: a.subject,
            details: a.details,
            created_by_name: a.created_by_name,
            created_at: a.created_at,
            lead_name: a.lead ? `${a.lead.first_name} ${a.lead.last_name}` : undefined,
            company_name: a.company ? a.company.name : undefined,
          }));
          setActivities(formatted);
        }
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Failed to load activities');
      } finally {
        setLoading(false);
      }
    };

    fetchData();
  }, [type, limit]);

  if (loading) {
    return (
      <UiBox sx={{ p: 3, border: '1px solid', borderColor: 'divider', borderRadius: 2, minHeight: 300 }}>
        <UiSkeleton variant="rectangular" height={40} sx={{ mb: 2 }} />
        {[...Array(5)].map((_, i) => (
          <UiSkeleton key={i} variant="rectangular" height={60} sx={{ mb: 1 }} />
        ))}
      </UiBox>
    );
  }

  if (error) {
    return (
      <UiBox sx={{ p: 3, border: '1px solid', borderColor: 'divider', borderRadius: 2, minHeight: 300, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <UiText color="text.secondary">{error}</UiText>
      </UiBox>
    );
  }

  return (
    <UiBox sx={{ p: 3, border: '1px solid', borderColor: 'divider', borderRadius: 2, minHeight: 300 }}>
      <UiBox sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 3 }}>
        <UiH3>Recent Activity</UiH3>
        <UiTabs value={activeTab} onChange={setActiveTab} variant="fullWidth">
          <UiTabList>
            <UiTab value="recent">Recent</UiTab>
            <UiTab value="upcoming">Upcoming</UiTab>
          </UiTabList>
        </UiTabs>
      </UiBox>

      <UiTabs value={activeTab} onChange={setActiveTab} variant="fullWidth">
        <UiTabPanel value="recent">
          {activities.length === 0 ? (
            <UiBox sx={{ textAlign: 'center', py: 8, color: 'text.secondary' }}>
              <TrendingUp size={32} sx={{ mb: 2, color: 'text.secondary' }} />
              <UiText variant="body1">No recent activity</UiText>
              <UiText variant="body2" color="text.secondary" sx={{ mt: 1 }}>
                Activity will appear here as your team works on leads and deals
              </UiText>
            </UiBox>
          ) : (
            <UiBox sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              {activities.slice(0, limit).map((activity) => (
                <ActivityItem key={activity.id} activity={activity} />
              ))}
            </UiBox>
          )}
        </UiTabPanel>

        <UiTabPanel value="upcoming">
          <UiBox sx={{ textAlign: 'center', py: 8, color: 'text.secondary' }}>
            <Clock size={32} sx={{ mb: 2, color: 'text.secondary' }} />
            <UiText variant="body1">Upcoming Tasks & Follow-ups</UiText>
            <UiText variant="body2" color="text.secondary" sx={{ mt: 1 }}>
              Connect your calendar to see upcoming meetings and deadlines
            </UiText>
          </UiBox>
        </UiTabPanel>
      </UiTabs>
    </UiBox>
  );
}

function ActivityItem({ activity }: { activity: {
  id: string;
  kind: string;
  subject: string;
  details: string;
  created_by_name?: string;
  created_at: string;
  lead_name?: string;
  company_name?: string;
} }) {
  const icon = ACTIVITY_ICONS[activity.kind] || <TrendingUp size={14} color="#6B7280" />;
  const colorClass = ACTIVITY_COLORS[activity.kind] || 'bg-slate-50 text-slate-700';

  return (
    <UiBox
      sx={{
        display: 'flex',
        gap: 2,
        p: 2,
        border: '1px solid',
        borderColor: 'divider',
        borderRadius: 1,
        bg: 'background.paper',
        transition: 'bg 0.2s',
        '&:hover': {
          bg: 'action.hover',
        },
      }}
    >
      <UiBox
        sx={{
          width: 36,
          height: 36,
          borderRadius: '50%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0,
          className: colorClass,
        }}
      >
        {icon}
      </UiBox>
      <UiBox sx={{ flex: 1, minWidth: 0 }}>
        <UiBox sx={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 2, mb: 0.5 }}>
          <UiBox sx={{ flex: 1, minWidth: 0 }}>
            <UiText variant="body2" weight="medium" sx={{ display: 'block' }}>
              {activity.subject}
            </UiText>
            {activity.details && (
              <UiText variant="caption" color="text.secondary" sx={{ mt: 0.5, display: 'block' }}>
                {activity.details}
              </UiText>
            )}
          </UiBox>
          <UiBox sx={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 0.5, minWidth: 100 }}>
            <UiText variant="caption" color="text.secondary">
              {formatDistanceToNow(new Date(activity.created_at), { addSuffix: true })}
            </UiText>
            <UiBadge variant="outlined" size="small" className={colorClass}>
              {activity.kind.replace(/_/g, ' ')}
            </UiBadge>
          </UiBox>
        </UiBox>
        <UiBox sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap', mt: 1, fontSize: 12, color: 'text.secondary' }}>
          {activity.created_by_name && (
            <UiBox sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
              <User size={12} />
              <span>{activity.created_by_name}</span>
            </UiBox>
          )}
          {activity.lead_name && (
            <UiBox sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
              <TrendingUp size={12} />
              <span>{activity.lead_name}</span>
            </UiBox>
          )}
          {activity.company_name && (
            <UiBox sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
              <DollarSign size={12} />
              <span>{activity.company_name}</span>
            </UiBox>
          )}
        </UiBox>
      </UiBox>
    </UiBox>
  );
}

