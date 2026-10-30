import { useEffect, useState } from "react";
import { useLoaderData, useFetcher } from "@remix-run/react";
import {
  Page,
  Card,
  LegacyCard,
  Text,
  TextField,
  Button,
  DataTable,
  ProgressBar,
  Banner,
  Spinner,
  BlockStack,
  InlineStack,
  InlineGrid,
} from "@shopify/polaris";
import { authenticate } from "../shopify.server";

const BACKEND_URL = process.env.BACKEND_URL || "https://jg84ww84400kskcgs8sssc48.154.38.169.116.sslip.io";
const BACKEND_TIMEOUT_MS = 8000;

const TYPE_LABELS = {
  confirmation_poll: "Order Confirmation",
  confirmation_reply: "Confirmation Reply",
  shipping_notification: "Shipping Update",
  abandoned_cart_reminder: "Abandoned Cart",
  voice_note_confirmation: "Voice Note (Confirmation)",
  voice_note_delivery: "Voice Note (Pre-Delivery)",
};

function formatTypeLabel(type) {
  return TYPE_LABELS[type] || type;
}

async function fetchWithTimeout(url, options = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), BACKEND_TIMEOUT_MS);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function defaultDateRange() {
  const today = new Date().toISOString().slice(0, 10);
  const fromDate = new Date(`${today}T00:00:00Z`);
  fromDate.setUTCDate(fromDate.getUTCDate() - 29);
  return { from: fromDate.toISOString().slice(0, 10), to: today };
}

export const loader = async ({ request }) => {
  const { session } = await authenticate.admin(request);
  const shop = session.shop;

  const url = new URL(request.url);
  const defaults = defaultDateRange();
  const from = url.searchParams.get("from") || defaults.from;
  const to = url.searchParams.get("to") || defaults.to;

  try {
    const res = await fetchWithTimeout(
      `${BACKEND_URL}/api/analytics?shop=${encodeURIComponent(shop)}&from=${from}&to=${to}`,
    );
    if (!res.ok) {
      throw new Error(`Backend returned ${res.status}`);
    }
    const data = await res.json();
    return { shop, from, to, data, error: null };
  } catch (err) {
    const message =
      err.name === "AbortError" ? "Backend did not respond in time" : err.message;
    return { shop, from, to, data: null, error: message };
  }
};

export default function Analytics() {
  const initial = useLoaderData();
  const fetcher = useFetcher();

  const [fromFilter, setFromFilter] = useState(initial.from);
  const [toFilter, setToFilter] = useState(initial.to);
  const [analytics, setAnalytics] = useState(initial);

  useEffect(() => {
    if (!fetcher.data) return;
    setAnalytics(fetcher.data);
  }, [fetcher.data]);

  const handleApply = () => {
    fetcher.load(`/app/analytics?from=${fromFilter}&to=${toFilter}`);
  };

  const isLoading = fetcher.state === "loading";

  const data = analytics.data || {};
  const totalMessages = data.totalMessages || 0;
  const breakdown = Array.isArray(data.messageTypeBreakdown)
    ? data.messageTypeBreakdown
    : [];
  const dailyTrend = Array.isArray(data.dailyTrend) ? data.dailyTrend : [];
  const daysWithActivity = data.daysWithActivity || 0;
  const messageTypesActive = breakdown.filter((row) => row.count > 0).length;
  const maxDailyCount = Math.max(1, ...dailyTrend.map((d) => d.count));

  const tableRows = breakdown.map((row) => [
    formatTypeLabel(row.type),
    row.count,
    `${row.percentage}%`,
  ]);

  return (
    <Page title="Analytics" backAction={{ content: "Home", url: "/app" }}>
      <BlockStack gap="500">
        {analytics.error && (
          <Banner tone="critical" title="Could not load analytics">
            <p>{analytics.error}</p>
          </Banner>
        )}

        <LegacyCard sectioned>
          <InlineStack gap="300" blockAlign="end" wrap>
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
            <Button variant="primary" onClick={handleApply} loading={isLoading}>
              Apply
            </Button>
          </InlineStack>
        </LegacyCard>

        {isLoading && (
          <InlineGrid columns={1}>
            <Spinner accessibilityLabel="Loading analytics" size="small" />
          </InlineGrid>
        )}

        <InlineGrid columns={{ xs: 1, md: 3 }} gap="400">
          <LegacyCard sectioned>
            <Text as="h3" variant="headingSm">
              Total Messages
            </Text>
            <Text as="p" variant="heading2xl">
              {totalMessages}
            </Text>
          </LegacyCard>
          <LegacyCard sectioned>
            <Text as="h3" variant="headingSm">
              Message Types
            </Text>
            <Text as="p" variant="heading2xl">
              {messageTypesActive}
            </Text>
          </LegacyCard>
          <LegacyCard sectioned>
            <Text as="h3" variant="headingSm">
              Days with Activity
            </Text>
            <Text as="p" variant="heading2xl">
              {daysWithActivity}
            </Text>
          </LegacyCard>
        </InlineGrid>

        <Card>
          <BlockStack gap="300">
            <Text as="h2" variant="headingMd">
              Daily Message Trend
            </Text>
            {dailyTrend.length === 0 ? (
              <Text as="p" tone="subdued">
                No data for this period.
              </Text>
            ) : (
              <BlockStack gap="150">
                {dailyTrend.map((day) => (
                  <InlineStack key={day.date} gap="300" blockAlign="center" wrap={false}>
                    <div style={{ width: "90px", flexShrink: 0 }}>
                      <Text as="span" tone="subdued">
                        {day.date}
                      </Text>
                    </div>
                    <div style={{ flex: 1 }}>
                      <ProgressBar
                        progress={Math.round((day.count / maxDailyCount) * 100)}
                        size="small"
                      />
                    </div>
                    <div style={{ width: "30px", textAlign: "right", flexShrink: 0 }}>
                      <Text as="span">{day.count}</Text>
                    </div>
                  </InlineStack>
                ))}
              </BlockStack>
            )}
          </BlockStack>
        </Card>

        <Card>
          <BlockStack gap="300">
            <Text as="h2" variant="headingMd">
              Message Statistics Breakdown
            </Text>
            {tableRows.length === 0 ? (
              <Text as="p" tone="subdued">
                No messages sent in this period.
              </Text>
            ) : (
              <DataTable
                columnContentTypes={["text", "numeric", "numeric"]}
                headings={["Message Type", "Count", "Percentage"]}
                rows={tableRows}
              />
            )}
          </BlockStack>
        </Card>
      </BlockStack>
    </Page>
  );
}
