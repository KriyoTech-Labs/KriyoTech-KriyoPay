"use client";

import List from "@mui/material/List";
import ListItemButton from "@mui/material/ListItemButton";
import ListItemText from "@mui/material/ListItemText";
import Typography from "@mui/material/Typography";
import { MainCard } from "./main-card";
import { ReportAreaChart } from "./ReportAreaChart";

interface ReportItem {
  label: string;
  value: string;
}

const reports: ReportItem[] = [
  { label: "Company Finance Growth", value: "+45.14%" },
  { label: "Company Expenses Ratio", value: "0.58%" },
  { label: "Business Risk Cases", value: "Low" },
];

export function AnalyticsReportCard() {
  return (
    <MainCard sx={{ mt: 2 }} withContent={false}>
      <List sx={{ p: 0, "& .MuiListItemButton-root": { py: 2 } }}>
        {reports.map((report, index) => (
          <ListItemButton key={index} divider={index < reports.length - 1}>
            <ListItemText primary={report.label} />
            <Typography variant="h5">{report.value}</Typography>
          </ListItemButton>
        ))}
      </List>
      <ReportAreaChart />
    </MainCard>
  );
}
