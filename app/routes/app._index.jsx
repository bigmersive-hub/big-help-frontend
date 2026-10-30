import { useEffect, useRef, useState } from "react";
import { useLoaderData, useFetcher } from "@remix-run/react";
import {
  Page,
  Card,
  Text,
  Badge,
  Banner,
  Button,
  Link,
  Icon,
  Checkbox,
  BlockStack,
  InlineStack,
} from "@shopify/polaris";
import {
  ChatIcon,
  DeliveryIcon,
  CartAbandonedIcon,
  MegaphoneIcon,
  NotificationIcon,
  MicrophoneIcon,
} from "@shopify/polaris-icons";
import { useAppBridge } from "@shopify/app-bridge-react";
import { authenticate } from "../shopify.server";

const BACKEND_URL = process.env.BACKEND_URL || "https://jg84ww84400kskcgs8sssc48.154.38.169.116.sslip.io";
const BACKEND_TIMEOUT_MS = 8000;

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

  const [statusResult, settingsResult, voiceNoteResult] = await Promise.allSettled([
    fetchWithTimeout(`${BACKEND_URL}/api/whatsapp/status?shop=${encodeURIComponent(shop)}`),
    fetchWithTimeout(`${BACKEND_URL}/api/settings?shop=${encodeURIComponent(shop)}`),
    fetchWithTimeout(`${BACKEND_URL}/api/voice-note?shop=${encodeURIComponent(shop)}`),
  ]);

  let whatsappStatus = null;
  let whatsappError = null;
  if (statusResult.status === "fulfilled" && statusResult.value.ok) {
    whatsappStatus = await statusResult.value.json();
  } else {
    whatsappError =
      statusResult.status === "rejected"
        ? describeError(statusResult.reason)
        : `Backend returned ${statusResult.value.status}`;
  }

  let settings = null;
  let settingsError = null;
  if (settingsResult.status === "fulfilled" && settingsResult.value.ok) {
    settings = await settingsResult.value.json();
  } else {
    settingsError =
      settingsResult.status === "rejected"
        ? describeError(settingsResult.reason)
        : `Backend returned ${settingsResult.value.status}`;
  }

  let voiceNoteStatus = null;
  if (voiceNoteResult.status === "fulfilled" && voiceNoteResult.value.ok) {
    voiceNoteStatus = await voiceNoteResult.value.json();
  }

  return { shop, whatsappStatus, whatsappError, settings, settingsError, voiceNoteStatus };
};

export const action = async ({ request }) => {
  const { session } = await authenticate.admin(request);
  const shop = session.shop;
  const formData = await request.formData();
  const automation = formData.get("automation");
  const enabled = formData.get("enabled") === "true";

  try {
    const res = await fetchWithTimeout(
      `${BACKEND_URL}/api/automations/toggle?shop=${encodeURIComponent(shop)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ automation, enabled }),
      },
    );
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      return { ok: false, error: body.error || "Failed to save setting" };
    }
    return { ok: true, error: null };
  } catch (err) {
    return { ok: false, error: describeError(err) };
  }
};

function AutomationToggleRow({ automationKey, icon, name, description, enabled, onToggled, settingsUrl }) {
  const fetcher = useFetcher();
  const shopify = useAppBridge();
  const previousEnabled = useRef(enabled);

  const handleChange = (checked) => {
    previousEnabled.current = enabled;
    onToggled(automationKey, checked);
    fetcher.submit(
      { automation: automationKey, enabled: String(checked) },
      { method: "POST" },
    );
  };

  useEffect(() => {
    if (!fetcher.data) return;
    if (fetcher.data.ok) {
      shopify.toast.show("Setting saved");
    } else {
      onToggled(automationKey, previousEnabled.current);
      shopify.toast.show(fetcher.data.error || "Failed to save setting", { isError: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fetcher.data]);

  const isSaving = fetcher.state !== "idle";

  return (
    <Card>
      <InlineStack align="space-between" blockAlign="center" gap="400">
        <InlineStack gap="300" blockAlign="center">
          <Icon source={icon} tone="base" />
          <BlockStack gap="050">
            <InlineStack gap="200" blockAlign="center">
              <Text as="span" fontWeight="bold">
                {name}
              </Text>
              <Badge tone={enabled ? "success" : undefined}>{enabled ? "On" : "Off"}</Badge>
            </InlineStack>
            <Text as="p" tone="subdued">
              {description}
            </Text>
          </BlockStack>
        </InlineStack>
        <InlineStack gap="300" blockAlign="center">
          <Checkbox
            label={`Toggle ${name}`}
            labelHidden
            checked={enabled}
            disabled={isSaving}
            onChange={handleChange}
          />
          <Button url={settingsUrl}>Settings</Button>
        </InlineStack>
      </InlineStack>
    </Card>
  );
}

export default function Home() {
  const initial = useLoaderData();

  const [toggles, setToggles] = useState({
    shipping: Boolean(initial.settings?.shipping_notification_enabled),
    abandoned_cart: Boolean(initial.settings?.abandoned_cart_enabled),
    offers: Boolean(initial.settings?.offers_enabled),
  });

  const handleToggled = (key, value) => {
    setToggles((prev) => ({ ...prev, [key]: value }));
  };

  const voiceNotesOn =
    Boolean(initial.voiceNoteStatus?.confirmation?.enabled) ||
    Boolean(initial.voiceNoteStatus?.delivery?.enabled);

  const whatsappConnected = initial.whatsappStatus?.connected ?? false;
  const whatsappPhone = initial.whatsappStatus?.phone;

  return (
    <Page title="Big Help">
      <BlockStack gap="500">
        {whatsappConnected ? (
          <Card>
            <InlineStack align="space-between" blockAlign="center">
              <InlineStack gap="300" blockAlign="center">
                <Badge tone="success">Connected</Badge>
                {whatsappPhone && <Text as="span">{whatsappPhone}</Text>}
              </InlineStack>
              <Link url="/app/connect">Manage Connection</Link>
            </InlineStack>
          </Card>
        ) : (
          <Banner
            tone="warning"
            title="WhatsApp not connected"
            action={{ content: "Connect WhatsApp", url: "/app/connect" }}
          >
            <p>Connect your WhatsApp number to start using automations.</p>
          </Banner>
        )}

        {initial.settingsError && (
          <Banner tone="critical" title="Could not load automation settings">
            <p>{initial.settingsError}</p>
          </Banner>
        )}

        <BlockStack gap="300">
          <Text as="h2" variant="headingMd">
            WhatsApp Automations
          </Text>

          <Card>
            <InlineStack align="space-between" blockAlign="center" gap="400">
              <InlineStack gap="300" blockAlign="center">
                <Icon source={ChatIcon} tone="base" />
                <BlockStack gap="050">
                  <InlineStack gap="200" blockAlign="center">
                    <Text as="span" fontWeight="bold">
                      Order Confirmation
                    </Text>
                    <Badge tone="success">On</Badge>
                  </InlineStack>
                  <Text as="p" tone="subdued">
                    Send WhatsApp polls to confirm COD orders automatically
                  </Text>
                </BlockStack>
              </InlineStack>
              <Button url="/app/settings/confirmation">Settings</Button>
            </InlineStack>
          </Card>

          <AutomationToggleRow
            automationKey="shipping"
            icon={DeliveryIcon}
            name="Order Fulfillment"
            description="Notify customers via WhatsApp when their order ships, with courier tracking"
            enabled={toggles.shipping}
            onToggled={handleToggled}
            settingsUrl="/app/settings/fulfillment"
          />

          <AutomationToggleRow
            automationKey="abandoned_cart"
            icon={CartAbandonedIcon}
            name="Abandoned Checkout"
            description="Recover lost sales by reminding customers who abandoned their cart"
            enabled={toggles.abandoned_cart}
            onToggled={handleToggled}
            settingsUrl="/app/settings/abandoned-cart"
          />

          <AutomationToggleRow
            automationKey="offers"
            icon={MegaphoneIcon}
            name="Bulk Broadcast"
            description="Send promotional offers to opted-in customers via WhatsApp"
            enabled={toggles.offers}
            onToggled={handleToggled}
            settingsUrl="/app/settings/broadcast"
          />

          <Card>
            <InlineStack align="space-between" blockAlign="center" gap="400">
              <InlineStack gap="300" blockAlign="center">
                <Icon source={MicrophoneIcon} tone="base" />
                <BlockStack gap="050">
                  <InlineStack gap="200" blockAlign="center">
                    <Text as="span" fontWeight="bold">
                      Voice Notes
                    </Text>
                    <Badge tone={voiceNotesOn ? "success" : undefined}>
                      {voiceNotesOn ? "On" : "Off"}
                    </Badge>
                  </InlineStack>
                  <Text as="p" tone="subdued">
                    Send a personal voice message after confirmation and before delivery
                  </Text>
                </BlockStack>
              </InlineStack>
              <Button url="/app/settings/voice-notes">Settings</Button>
            </InlineStack>
          </Card>

          <Card>
            <InlineStack align="space-between" blockAlign="center" gap="400">
              <InlineStack gap="300" blockAlign="center">
                <Icon source={NotificationIcon} tone="base" />
                <BlockStack gap="050">
                  <InlineStack gap="200" blockAlign="center">
                    <Text as="span" fontWeight="bold">
                      Back in Stock Alerts
                    </Text>
                    <Badge tone="attention">Coming Soon</Badge>
                  </InlineStack>
                  <Text as="p" tone="subdued">
                    Notify customers via WhatsApp when products are back in stock
                  </Text>
                </BlockStack>
              </InlineStack>
              <InlineStack gap="300" blockAlign="center">
                <Checkbox label="Toggle Back in Stock Alerts" labelHidden checked={false} disabled onChange={() => {}} />
                <Button disabled>Settings</Button>
              </InlineStack>
            </InlineStack>
          </Card>
        </BlockStack>

        <BlockStack gap="300">
          <Text as="h2" variant="headingMd">
            Quick Links
          </Text>
          <InlineStack gap="300">
            <Button url="/app/dashboard">View Dashboard</Button>
            <Button url="/app/analytics">Analytics</Button>
            <Button url="/app/plans">Plans &amp; Usage</Button>
          </InlineStack>
        </BlockStack>
      </BlockStack>
    </Page>
  );
}
