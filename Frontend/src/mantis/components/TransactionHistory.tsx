"use client";

import List from "@mui/material/List";
import ListItem from "@mui/material/ListItem";
import ListItemButton from "@mui/material/ListItemButton";
import ListItemAvatar from "@mui/material/ListItemAvatar";
import ListItemText from "@mui/material/ListItemText";
import Avatar from "@mui/material/Avatar";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import Box from "@mui/material/Box";
import { MainCard } from "./main-card";
import { CardGiftcard, Message, Settings } from "@mui/icons-material";

interface TransactionItem {
  icon: React.ReactNode;
  iconColor: "success" | "primary" | "error" | "warning" | "info";
  title: string;
  secondary: string;
  amount: string;
  percentage: string;
  isPositive: boolean;
}

const transactions: TransactionItem[] = [
  {
    icon: <CardGiftcard />,
    iconColor: "success",
    title: "Order #002434",
    secondary: "Today, 2:00 AM",
    amount: "+ $1,430",
    percentage: "78%",
    isPositive: true,
  },
  {
    icon: <Message />,
    iconColor: "primary",
    title: "Order #984947",
    secondary: "5 August, 1:45 PM",
    amount: "+ $302",
    percentage: "8%",
    isPositive: true,
  },
  {
    icon: <Settings />,
    iconColor: "error",
    title: "Order #988784",
    secondary: "7 hours ago",
    amount: "+ $682",
    percentage: "16%",
    isPositive: true,
  },
];

const avatarSX = {
  width: 36,
  height: 36,
  fontSize: "1rem",
};

const actionSX = {
  mt: 0.75,
  ml: 1,
  top: "auto",
  right: "auto",
  alignSelf: "flex-start" as const,
  transform: "none",
  position: "relative" as const,
};

export function TransactionHistory() {
  return (
    <MainCard sx={{ mt: 2 }} withContent={false}>
      <List
        component="nav"
        sx={{
          px: 0,
          py: 0,
          "& .MuiListItemButton-root": {
            py: 1.5,
            px: 2,
            "& .MuiAvatar-root": avatarSX,
            "& .MuiListItemSecondaryAction-root": { ...actionSX },
          },
        }}
      >
        {transactions.map((transaction, index) => (
          <ListItem
            key={index}
            component={ListItemButton}
            divider={index < transactions.length - 1}
            secondaryAction={
              <Stack sx={{ alignItems: "flex-end" }}>
                <Typography variant="subtitle1" noWrap>
                  {transaction.amount}
                </Typography>
                <Typography
                  variant="h6"
                  sx={{
                    color: transaction.isPositive
                      ? "success.main"
                      : "secondary.main",
                  }}
                  noWrap
                >
                  {transaction.percentage}
                </Typography>
              </Stack>
            }
          >
            <ListItemAvatar>
              <Avatar
                sx={{
                  color: `${transaction.iconColor}.main`,
                  bgcolor: `${transaction.iconColor}.light`,
                }}
              >
                {transaction.icon}
              </Avatar>
            </ListItemAvatar>
            <ListItemText
              primary={
                <Typography variant="subtitle1">{transaction.title}</Typography>
              }
              secondary={transaction.secondary}
            />
          </ListItem>
        ))}
      </List>
    </MainCard>
  );
}
