"use client";

import Avatar from "@mui/material/Avatar";
import AvatarGroup from "@mui/material/AvatarGroup";
import Button from "@mui/material/Button";
import Grid from "@mui/material/Grid";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import Box from "@mui/material/Box";
import { MainCard } from "./main-card";

const avatars = [
  "/assets/images/users/avatar-1.png",
  "/assets/images/users/avatar-2.png",
  "/assets/images/users/avatar-3.png",
  "/assets/images/users/avatar-4.png",
];

export function HelpSupportCard() {
  return (
    <MainCard sx={{ mt: 2 }}>
      <Stack sx={{ gap: 3 }}>
        <Grid
          container
          sx={{ alignItems: "center", justifyContent: "space-between" }}
        >
          <Grid>
            <Stack>
              <Typography variant="h5" noWrap>
                Help & Support Chat
              </Typography>
              <Typography
                variant="caption"
                sx={{ color: "secondary.main" }}
                noWrap
              >
                Typical replay within 5 min
              </Typography>
            </Stack>
          </Grid>
          <Grid>
            <AvatarGroup
              sx={{ "& .MuiAvatar-root": { width: 32, height: 32 } }}
            >
              {avatars.map((avatar, index) => (
                <Avatar key={index} alt={`User ${index + 1}`} src={avatar} />
              ))}
            </AvatarGroup>
          </Grid>
        </Grid>
        <Button
          size="small"
          variant="contained"
          sx={{ textTransform: "capitalize" }}
        >
          Need Help?
        </Button>
      </Stack>
    </MainCard>
  );
}
