import { WarehouseWorkspace } from "@/features/warehouse/workspace";
import { activeRegisterFilters } from "@/lib/register-filters";

export default function WarehousePage() {
  return (
    <WarehouseWorkspace
      registers={[
        {
          name: "Stock balances",
          endpoint: "/warehouse/balances",
          numeric: ["quantity_on_hand", "quantity_allocated", "pickable"],
          columns: [
            ["stock_item__code", "Item code"],
            ["stock_item__name", "Item"],
            ["location__name", "Location"],
            ["stock_owner", "Stock owner"],
            ["quantity_on_hand", "On hand"],
            ["quantity_allocated", "Allocated"],
            ["pickable", "Available to pick"],
          ],
        },
        {
          name: "Items",
          endpoint: "/warehouse/items",
          filters: activeRegisterFilters,
          numeric: ["reorder_level"],
          columns: [
            ["code", "Code"],
            ["name", "Item"],
            ["category", "Category"],
            ["reorder_level", "Reorder level"],
            ["is_active", "Status"],
          ],
        },
        {
          name: "Locations",
          endpoint: "/warehouse/locations",
          filters: activeRegisterFilters,
          columns: [
            ["code", "Code"],
            ["name", "Location"],
            ["location_type", "Type"],
            ["is_active", "Status"],
          ],
        },
      ]}
    />
  );
}
