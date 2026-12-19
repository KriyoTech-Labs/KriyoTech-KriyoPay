import { cleanup, render, screen } from "@/test/test-utils";
import { afterEach, expect, it, vi } from "vitest";
import { generateMetadata } from "@/app/(dashboard)/products/[product]/page";
import IconProductsWorkspace from "@/features/icon-products/workspace";
import ProductsPage from "@/app/(dashboard)/products/page";
import { iconProducts } from "@/lib/icon-products";
import { workspaceNavigation } from "@/lib/workspace-navigation";
import { WhiteLabelThemeProvider } from "./WhiteLabelThemeProvider";
import { WorkspaceSidebar } from "./workspace-sidebar";

const routing = vi.hoisted(() => ({ pathname: "/products/kriyobill" }));

vi.mock("next/navigation", () => ({
  usePathname: () => routing.pathname,
  useRouter: () => ({ prefetch: vi.fn() }),
}));
vi.mock("@/lib/api", () => ({
  API_URL: "/api/v1",
  workspaceKey: () => "test-workspace",
}));
vi.mock("@/components/workspace-loading", () => ({
  WorkspaceLoading: () => null,
}));

afterEach(() => {
  cleanup();
  document
    .querySelectorAll('link[rel="icon"]')
    .forEach((link) => link.remove());
  document.title = "";
  vi.unstubAllGlobals();
});

it.each([
  ["kriyobill", "KriyoBill"],
  ["kriyoroute", "KriyoRoute"],
  ["kriyoverify", "KriyoVerify"],
  ["kriyobudget", "KriyoBudget"],
  ["kriyocollect", "KriyoCollect"],
])("sets independent tab metadata for %s", async (slug, name) => {
  await expect(
    generateMetadata({ params: Promise.resolve({ product: slug }) }),
  ).resolves.toEqual({
    title: name,
    icons: {
      icon: {
        url: `/product-icons/${slug}.svg`,
        type: "image/svg+xml",
        sizes: "any",
      },
    },
  });
});

it("shows the favicon artwork beside the product names in the sidebar and on the pages", () => {
  const navigation = workspaceNavigation({
    role: "OWNER",
    entitlements: { features: {} },
  });
  const sidebar = render(
    <WorkspaceSidebar
      navigation={navigation}
      pathname="/products"
      collapsed={false}
      favorites={[]}
      recent={[]}
      groups={{ "/products": true }}
      summary={null}
      onGroupChange={vi.fn()}
      onSearch={vi.fn()}
    />,
  );
  const directory = render(<ProductsPage />);

  for (const { slug, name, title } of iconProducts) {
    const params = { product: slug };
    const expected = `/product-icons/${slug}.svg`;
    const page = render(<IconProductsWorkspace slug={params.product} />);
    const names = [
      sidebar.getByRole("link", { name }),
      directory.getByRole("heading", { name }),
      page.getByRole("heading", { name: `${name} · ${title}` }),
    ];
    for (const element of names) {
      const icon = element.querySelector("img");
      expect(icon?.getAttribute("src")).toBe(expected);
      expect(icon?.getAttribute("alt")).toBe("");
    }
    page.unmount();
  }
});

it("applies the workspace favicon outside product pages and leaves product metadata intact", async () => {
  routing.pathname = "/";
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        companyName: "Test Company",
        favicon: "/workspace-icon.png",
      }),
    }),
  );
  const provider = (
    <WhiteLabelThemeProvider>
      <span>Workspace ready</span>
    </WhiteLabelThemeProvider>
  );
  const { rerender } = render(provider);
  await screen.findByText("Workspace ready");
  expect(document.querySelector('link[rel="icon"]')?.getAttribute("href")).toBe(
    "/workspace-icon.png",
  );

  routing.pathname = "/products/kriyobill";
  const productIcon = document.createElement("link");
  productIcon.rel = "icon";
  productIcon.href = "/product-icons/kriyobill.svg";
  document.head.appendChild(productIcon);
  document.title = "KriyoBill";
  rerender(
    <WhiteLabelThemeProvider>
      <span>Workspace ready</span>
    </WhiteLabelThemeProvider>,
  );
  expect([...document.querySelectorAll('link[rel="icon"]')]).toEqual([
    productIcon,
  ]);
  expect(document.title).toBe("KriyoBill");
});
