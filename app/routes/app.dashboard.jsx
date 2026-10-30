import { useEffect, useRef, useState } from "react";
import { useLoaderData, useFetcher } from "@remix-run/react";
import {
  Page,
  Layout,
  LegacyCard,
  InlineGrid,
  InlineStack,
  Text,
  Banner,
  DataTable,
  Badge,
  Select,
  TextField,
  Button,
  Spinner,
  EmptyState,
  BlockStack,
} from "@shopify/polaris";
import { authenticate } from "../shopify.server";

const BACKEND_URL = process.env.BACKEND_URL || "https://jg84ww84400kskcgs8sssc48.154.38.169.116.sslip.io";
const BACKEND_TIMEOUT_MS = 8000;

const STATUS_OPTIONS = [
  { label: "All", value: "" },
  { label: "Confirmed", value: "confirmed" },
  { label: "Cancelled", value: "cancelled" },
  { label: "Pending", value: "pending" },
  { label: "No Response", value: "no_response" },
];

async function fetchWithTimeout(url, options = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), BACKEND_TIMEOUT_MS);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function buildDashboardUrl(status, from, to) {
  const params = new URLSearchParams();
  if (status) params.set("status", status);
  if (from) params.set("from", from);
  if (to) params.set("to", to);
  const qs = params.toString();
  return qs ? `/app/dashboard?${qs}` : "/app/dashboard";
}

export const loader = async ({ request }) => {
  const { session } = await authenticate.admin(request);
  const shop = session.shop;

  const url = new URL(request.url);
  const status = url.searchParams.get("status");
  const from = url.searchParams.get("from");
  const to = url.searchParams.get("to");

  const backendParams = new URLSearchParams({ shop });
  if (status) backendParams.set("status", status);
  if (from) backendParams.set("from", from);
  if (to) backendParams.set("to", to);

  try {
    const res = await fetchWithTimeout(
      `${BACKEND_URL}/api/dashboard?${backendParams.toString()}`,
    );
    if (!res.ok) {
      throw new Error(`Backend returned ${res.status}`);
    }
    const data = await res.json();
    return { shop, data, error: null };
  } catch (err) {
    const message =
      err.name === "AbortError"
        ? "Backend did not respond in time"
        : err.message;
    return { shop, data: null, error: message };
  }
};

const STATUS_BADGE = {
  confirmed: { tone: "success", label: "Confirmed" },
  cancelled: { tone: "critical", label: "Cancelled" },
  pending: { tone: "attention", label: "Pending" },
  no_response: { tone: "warning", label: "No Response" },
};

function formatTime(value) {
  if (!value) return "-";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "-";
  return date.toLocaleString();
}

export default function Dashboard() {
  const initial = useLoaderData();
  const fetcher = useFetcher();
  const [dashboard, setDashboard] = useState(initial);

  const [statusFilter, setStatusFilter] = useState("");
  const [fromFilter, setFromFilter] = useState("");
  const [toFilter, setToFilter] = useState("");
  const [isFilterLoading, setIsFilterLoading] = useState(false);

  const filtersRef = useRef({ status: "", from: "", to: "" });
  useEffect(() => {
    filtersRef.current = { status: statusFilter, from: fromFilter, to: toFilter };
  }, [statusFilter, fromFilter, toFilter]);

  useEffect(() => {
    const interval = setInterval(() => {
      const { status, from, to } = filtersRef.current;
      fetcher.load(buildDashboardUrl(status, from, to));
    }, 30000);
    return () => clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!fetcher.data) return;

    setIsFilterLoading(false);

    try {
      const next = fetcher.data;
      const isValidShape =
        next &&
        typeof next === "object" &&
        ("error" in next || "data" in next);

      if (!isValidShape) {
        console.error("Dashboard auto-refresh error: unexpected response shape", next);
        return;
      }

      setDashboard(next);
    } catch (err) {
      console.error("Dashboard auto-refresh error:", err);
      // Don't update state on error - keep showing last good data
    }
  }, [fetcher.data]);

  const isRefreshing = fetcher.state === "loading";

  const handleApplyFilters = () => {
    setIsFilterLoading(true);
    fetcher.load(buildDashboardUrl(statusFilter, fromFilter, toFilter));
  };

  const handleClearFilters = () => {
    setStatusFilter("");
    setFromFilter("");
    setToFilter("");
    setIsFilterLoading(true);
    fetcher.load("/app/dashboard");
  };

  if (!dashboard) {
    return (
      <Page title="Big Help Dashboard">
        <BlockStack inlineAlign="center">
          <Spinner accessibilityLabel="Loading dashboard" size="large" />
        </BlockStack>
      </Page>
    );
  }

  if (dashboard.error) {
    return (
      <Page title="Big Help Dashboard">
        <Banner tone="critical" title="Could not load dashboard">
          <p>{dashboard.error}</p>
        </Banner>
      </Page>
    );
  }

  const data = dashboard.data || {};
  const todayStats = data.todayStats || {};
  const confirmations = Array.isArray(data.recentConfirmations)
    ? data.recentConfirmations
    : [];
  const whatsappConnected = data.whatsappStatus?.connected ?? false;

  const rows = confirmations.map((c) => {
    const badge = STATUS_BADGE[c?.final_status] || STATUS_BADGE.pending;
    return [
      c?.order_name || c?.order_id || "-",
      c?.customer_name || "-",
      c?.customer_phone || "-",
      <Badge tone={badge.tone} key={c?.id ?? Math.random()}>
        {badge.label}
      </Badge>,
      formatTime(c?.wa_sent_at || c?.created_at),
    ];
  });

  return (
    <Page title="Big Help Dashboard">
      <BlockStack gap="500">
        {!whatsappConnected && (
          <Banner
            tone="warning"
            title="WhatsApp not connected"
            action={{ content: "Connect WhatsApp", url: "/app/connect" }}
          >
            <p>
              Connect your WhatsApp number to start sending order
              confirmations.
            </p>
          </Banner>
        )}

        {isRefreshing && !isFilterLoading && (
          <InlineGrid columns={1}>
            <Spinner accessibilityLabel="Refreshing dashboard" size="small" />
          </InlineGrid>
        )}

        <Layout>
          <Layout.Section>
            <InlineGrid columns={4} gap="400">
              <LegacyCard sectioned>
                <Text as="h3" variant="headingSm">
                  Today's Orders
                </Text>
                <Text as="p" variant="heading2xl">
                  {todayStats.total || 0}
                </Text>
              </LegacyCard>
              <LegacyCard sectioned>
                <Text as="h3" variant="headingSm">
                  Confirmed
                </Text>
                <Text as="p" variant="heading2xl" tone="success">
                  {todayStats.confirmed || 0}
                </Text>
              </LegacyCard>
              <LegacyCard sectioned>
                <Text as="h3" variant="headingSm">
                  Cancelled
                </Text>
                <Text as="p" variant="heading2xl" tone="critical">
                  {todayStats.cancelled || 0}
                </Text>
              </LegacyCard>
              <LegacyCard sectioned>
                <Text as="h3" variant="headingSm">
                  Pending
                </Text>
                <Text as="p" variant="heading2xl" tone="caution">
                  {todayStats.pending || 0}
                </Text>
              </LegacyCard>
            </InlineGrid>
          </Layout.Section>

          <Layout.Section>
            <LegacyCard sectioned>
              <InlineStack gap="300" blockAlign="end" wrap>
                <div style={{ minWidth: "160px" }}>
                  <Select
                    label="Status"
                    options={STATUS_OPTIONS}
                    value={statusFilter}
                    onChange={setStatusFilter}
                  />
                </div>
                <TextField
                  label="From"
                  type="date"
                  value={fromFilter}
                  onChange={setFromFilter}
                  autoComplete="off"
                />
                <TextField
                  label="To"
                  type="date"
                  value={toFilter}
                  onChange={setToFilter}
                  autoComplete="off"
                />
                <Button variant="primary" onClick={handleApplyFilters} loading={isFilterLoading}>
                  Apply Filters
                </Button>
                <Button onClick={handleClearFilters} disabled={isFilterLoading}>
                  Clear
                </Button>
              </InlineStack>
            </LegacyCard>
          </Layout.Section>

          <Layout.Section>
            <LegacyCard>
              {isFilterLoading ? (
                <BlockStack inlineAlign="center">
                  <div style={{ padding: "40px 0" }}>
                    <Spinner accessibilityLabel="Loading orders" size="large" />
                  </div>
                </BlockStack>
              ) : rows.length === 0 ? (
                <EmptyState
                  heading="No orders yet"
                  image="https://cdn.shopify.com/s/files/1/0262/4071/2726/files/emptystate-files.png"
                >
                  <p>
                    Once customers place COD orders, confirmations will show
                    up here.
                  </p>
                </EmptyState>
              ) : (
                <DataTable
                  columnContentTypes={[
                    "text",
                    "text",
                    "text",
                    "text",
                    "text",
                  ]}
                  headings={["Order", "Customer", "Phone", "Status", "Time"]}
                  rows={rows}
                />
              )}
            </LegacyCard>
          </Layout.Section>
        </Layout>
      </BlockStack>
    </Page>
  );
}
