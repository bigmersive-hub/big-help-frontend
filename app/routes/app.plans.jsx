import { useEffect } from "react";
import { useLoaderData, useFetcher } from "@remix-run/react";
import {
  Page,
  Card,
  Text,
  Badge,
  Button,
  ProgressBar,
  Banner,
  BlockStack,
  InlineStack,
  InlineGrid,
} from "@shopify/polaris";
import { useAppBridge } from "@shopify/app-bridge-react";
import { authenticate } from "../shopify.server";

const BACKEND_URL = process.env.BACKEND_URL || "https://jg84ww84400kskcgs8sssc48.154.38.169.116.sslip.io";
const BACKEND_TIMEOUT_MS = 8000;

const PLAN_INFO = {
  free: { name: "Free", price: "$0/month", limitLabel: "300 messages" },
  starter: { name: "Starter", price: "$10/month", limitLabel: "5,000 messages" },
  ultimate: { name: "Ultimate", price: "$29/month", limitLabel: "Unlimited messages" },
};

async function fetchWithTimeout(url, options = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), BACKEND_TIMEOUT_MS);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function describeError(err) {
  return err?.name === "AbortError" ? "Backend did not respond in time" : err.message;
}

export const loader = async ({ request }) => {
  const { session } = await authenticate.admin(request);
  const shop = session.shop;

  try {
    const res = await fetchWithTimeout(
      `${BACKEND_URL}/api/plan-usage?shop=${encodeURIComponent(shop)}`,
    );
    if (!res.ok) {
      throw new Error(`Backend returned ${res.status}`);
    }
    const usage = await res.json();
    return { shop, usage, error: null };
  } catch (err) {
    return { shop, usage: null, error: describeError(err) };
  }
};

export const action = async ({ request }) => {
  const { session } = await authenticate.admin(request);
  const shop = session.shop;
  const formData = await request.formData();
  const plan = formData.get("plan");

  try {
    const res = await fetchWithTimeout(
      `${BACKEND_URL}/api/billing/upgrade?shop=${encodeURIComponent(shop)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ plan }),
      },
    );
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { ok: false, error: body.error || "Failed to start upgrade" };
    }
    return { ok: true, confirmationUrl: body.confirmationUrl, error: null };
  } catch (err) {
    return { ok: false, error: describeError(err) };
  }
};

export default function Plans() {
  const initial = useLoaderData();
  const fetcher = useFetcher();
  const shopify = useAppBridge();

  useEffect(() => {
    if (!fetcher.data) return;
    if (fetcher.data.ok && fetcher.data.confirmationUrl) {
      window.top.location.href = fetcher.data.confirmationUrl;
    } else if (fetcher.data.error) {
      shopify.toast.show(fetcher.data.error, { isError: true });
    }
  }, [fetcher.data, shopify]);

  const handleUpgrade = (plan) => {
    fetcher.submit({ plan }, { method: "POST" });
  };

  const isUpgrading = fetcher.state !== "idle";
  const usage = initial.usage;
  const currentPlan = usage?.plan || "free";
  const currentPlanInfo = PLAN_INFO[currentPlan] || PLAN_INFO.free;

  const usagePercent =
    usage && usage.limit ? Math.min(100, Math.round((usage.used / usage.limit) * 100)) : 0;

  return (
    <Page title="Plans & Usage" backAction={{ content: "Home", url: "/app" }}>
      <BlockStack gap="500">
        {initial.error && (
          <Banner tone="critical" title="Could not load plan usage">
            <p>{initial.error}</p>
          </Banner>
        )}

        <Card>
          <BlockStack gap="200">
            <Text as="h2" variant="headingMd">
              Current Plan
            </Text>
            <InlineStack gap="200" blockAlign="center">
              <Badge tone="success">{currentPlanInfo.name}</Badge>
              <Text as="span">{currentPlanInfo.price}</Text>
            </InlineStack>
          </BlockStack>
        </Card>

        {usage && (
          <Card>
            <BlockStack gap="300">
              <Text as="h2" variant="headingMd">
                Your Usage This Period
              </Text>
              {usage.limit === null ? (
                <Text as="p">{usage.used} messages used (unlimited)</Text>
              ) : (
                <>
                  <Text as="p">
                    {usage.used} of {usage.limit} messages used
                  </Text>
                  <ProgressBar
                    progress={usagePercent}
                    size="small"
                    tone={usage.isOverLimit ? "critical" : "primary"}
                  />
                </>
              )}
              {usage.isOverLimit && (
                <Banner tone="warning" title="Plan limit reached">
                  <p>
                    You&apos;ve reached your plan limit. New messages
                    won&apos;t send until you upgrade or your next billing
                    period starts.
                  </p>
                </Banner>
              )}
            </BlockStack>
          </Card>
        )}

        <Card>
          <BlockStack gap="400">
            <Text as="h2" variant="headingMd">
              Available Plans
            </Text>
            <InlineGrid columns={{ xs: 1, md: 3 }} gap="400">
              <Card>
                <BlockStack gap="200">
                  <Text as="h3" variant="headingSm">
                    Free
                  </Text>
                  <Text as="p" variant="heading2xl">
                    $0/month
                  </Text>
                  <Text as="p" tone="subdued">
                    300 messages
                  </Text>
                  {currentPlan === "free" ? (
                    <Button disabled fullWidth>
                      Current Plan
                    </Button>
                  ) : (
                    <Text as="p" tone="subdued">
                      Downgrade available by contacting support
                    </Text>
                  )}
                </BlockStack>
              </Card>

              <Card>
                <BlockStack gap="200">
                  <Text as="h3" variant="headingSm">
                    Starter
                  </Text>
                  <Text as="p" variant="heading2xl">
                    $10/month
                  </Text>
                  <Text as="p" tone="subdued">
                    5,000 messages
                  </Text>
                  {currentPlan === "starter" ? (
                    <Button disabled fullWidth>
                      Current Plan
                    </Button>
                  ) : (
                    <Button
                      variant="primary"
                      fullWidth
                      onClick={() => handleUpgrade("starter")}
                      loading={isUpgrading}
                    >
                      Upgrade
                    </Button>
                  )}
                </BlockStack>
              </Card>

              <Card>
                <BlockStack gap="200">
                  <Text as="h3" variant="headingSm">
                    Ultimate
                  </Text>
                  <Text as="p" variant="heading2xl">
                    $29/month
                  </Text>
                  <Text as="p" tone="subdued">
                    Unlimited messages
                  </Text>
                  {currentPlan === "ultimate" ? (
                    <Button disabled fullWidth>
                      Current Plan
                    </Button>
                  ) : (
                    <Button
                      variant="primary"
                      fullWidth
                      onClick={() => handleUpgrade("ultimate")}
                      loading={isUpgrading}
                    >
                      Upgrade
                    </Button>
                  )}
                </BlockStack>
              </Card>
            </InlineGrid>
          </BlockStack>
        </Card>
      </BlockStack>
    </Page>
  );
}
