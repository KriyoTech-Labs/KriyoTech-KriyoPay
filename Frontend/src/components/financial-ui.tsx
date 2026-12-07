"use client";
import { useLanguage, translateStatus } from "@/components/language-provider";

import React, { type ReactNode } from "react";
import Box from "@mui/material/Box";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import Paper from "@mui/material/Paper";
import Chip from "@mui/material/Chip";
import IconButton from "@mui/material/IconButton";
import Tooltip from "@mui/material/Tooltip";
import {
  CheckCircle2,
  Clock3,
  CircleAlert,
  Link2,
  Copy,
  CircleX,
  RotateCcw,
} from "lucide-react";
import {
  financialDate,
  formatMoney,
  reconciliationLabels,
} from "@/lib/finance";
import { showNotice } from "@/components/product-dialogs";
import { EnterpriseHeading } from "@/components/enterprise-page";
import { paymentStatusColors } from "@/lib/brand-colors";

export { financeTokens } from "@/lib/finance-design";
export function Money({ value, large = false, currency = "INR" }: { value:string;large?:boolean;currency?:string }) { return <Typography component="span" sx={{fontVariantNumeric:"tabular-nums",fontWeight:700,fontSize:large?{xs:22,sm:28}:"inherit",whiteSpace:"normal",overflowWrap:"anywhere",letterSpacing:large?"-0.025em":undefined}}>{formatMoney(value,currency)}</Typography>; }
export function FinancialHeader({ title, description, action }: { title:string;description:string;action?:ReactNode }) {
  return <Box sx={{mb:3}}><EnterpriseHeading title={title} description={description} actions={action} /></Box>;
}
export function FinancialHeader({
  eyebrow,
  title,
  description,
  action,
}: {
  eyebrow: string;
  title: string;
  description: string;
  action?: ReactNode;
}) {
  const { t } = useLanguage();
  const state:Record<string,{tone:keyof typeof paymentStatusColors;icon:typeof Clock3;label?:string}>={
    UNMATCHED:{tone:"overdue",icon:CircleAlert},MATCHED:{tone:"pending",icon:Link2},RECONCILED:{tone:"paid",icon:CheckCircle2},DUPLICATE:{tone:"failed",icon:Copy},
    RECORDED:{tone:"pending",icon:CheckCircle2,label:"Payment recorded"},PENDING:{tone:"pending",icon:Clock3},PROCESSING:{tone:"pending",icon:Clock3},COMPLETED:{tone:"paid",icon:CheckCircle2},FAILED:{tone:"failed",icon:CircleX},REFUNDED:{tone:"cancelled",icon:RotateCcw},REVERSED:{tone:"cancelled",icon:RotateCcw},
  };
  const info=state[status]||{tone:"cancelled" as const,icon:Clock3};const Icon=info.icon;
  const label = reconciliationLabels[status] || info.label;
  return <Chip size="small" icon={<Icon size={14} aria-hidden/>} label={label ? t(label) : translateStatus(status.toLowerCase(), t)}
    sx={{...paymentStatusColors[info.tone],maxWidth:"100%",height:"auto",minHeight:26,"& .MuiChip-icon":{color:"inherit"},"& .MuiChip-label":{whiteSpace:"normal",py:0.4}}}/>;
}
export { financialDate };
