"use client";

import { useState } from "react";
import { Input } from "@/components/ui/input";
import { MenuItem, TextField } from "@mui/material";
import { Button } from "@/components/ui/button";
import { Filter, X } from "lucide-react";

interface VehicleFiltersProps {
  onFilterChange?: (filters: { status?: string; search?: string }) => void;
}

export function VehicleFilters({
  onFilterChange = () => {},
}: VehicleFiltersProps) {
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");

  const handleSearchChange = (value: string) => {
    setSearch(value);
    onFilterChange({ status: status || undefined, search: value || undefined });
  };

  const handleStatusChange = (value: string) => {
    setStatus(value);
    onFilterChange({ status: value || undefined, search: search || undefined });
  };

  const handleClear = () => {
    setSearch("");
    setStatus("");
    onFilterChange({});
  };

  const hasFilters = search || status;

  return (
    <div className="flex flex-col sm:flex-row gap-4">
      <div className="relative flex-1">
        <Filter className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
        <Input
          placeholder="Search vehicles..."
          value={search}
          onChange={(e) => handleSearchChange(e.target.value)}
          className="pl-10"
        />
      </div>
      <TextField
        select
        label="Status"
        value={status}
        onChange={(event) => handleStatusChange(event.target.value)}
        sx={{ minWidth: 200 }}
      >
        <MenuItem value="">All Statuses</MenuItem>
        <MenuItem value="active">Active</MenuItem>
        <MenuItem value="inactive">Inactive</MenuItem>
        <MenuItem value="maintenance">Maintenance</MenuItem>
      </TextField>
      {hasFilters && (
        <Button variant="ghost" size="icon" onClick={handleClear}>
          <X className="h-4 w-4" />
        </Button>
      )}
    </div>
  );
}
