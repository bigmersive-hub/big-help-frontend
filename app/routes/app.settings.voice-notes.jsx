import { useEffect, useRef, useState } from "react";
import { useLoaderData, useFetcher, useRevalidator } from "@remix-run/react";
import {
  Page,
  Card,
  Text,
  Badge,
  RangeSlider,
  Checkbox,
  Button,
  DropZone,
  BlockStack,
  InlineStack,
  Banner,
} from "@shopify/polaris";
import { useAppBridge } from "@shopify/app-bridge-react";
import { authenticate } from "../shopify.server";

const BACKEND_URL = process.env.BACKEND_URL || "https://jg84ww84400kskcgs8sssc48.154.38.169.116.sslip.io";
const BACKEND_TIMEOUT_MS = 8000;

const ACCEPTED_AUDIO_TYPES =
  "audio/mpeg,audio/mp4,audio/x-m4a,audio/wav,audio/wave,audio/x-wav,audio/ogg,audio/webm";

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

  const [settingsResult, voiceNoteResult] = await Promise.allSettled([
    fetchWithTimeout(`${BACKEND_URL}/api/settings?shop=${encodeURIComponent(shop)}`),
    fetchWithTimeout(`${BACKEND_URL}/api/voice-note?shop=${encodeURIComponent(shop)}`),
  ]);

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
  let voiceNoteError = null;
  if (voiceNoteResult.status === "fulfilled" && voiceNoteResult.value.ok) {
    voiceNoteStatus = await voiceNoteResult.value.json();
  } else {
    voiceNoteError =
      voiceNoteResult.status === "rejected"
        ? describeError(voiceNoteResult.reason)
        : `Backend returned ${voiceNoteResult.value.status}`;
  }

  return { shop, settings, settingsError, voiceNoteStatus, voiceNoteError, backendUrl: BACKEND_URL };
};

export const action = async ({ request }) => {
  const { session } = await authenticate.admin(request);
  const shop = session.shop;
  const formData = await request.formData();
  const intent = formData.get("intent");

  if (intent === "toggle") {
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
  }

  if (intent === "upload") {
    const slot = formData.get("slot");
    const audio = formData.get("audio");

    try {
      const backendForm = new FormData();
      backendForm.append("audio", audio, audio.name);

      const res = await fetchWithTimeout(
        `${BACKEND_URL}/api/voice-note/${slot}/upload?shop=${encodeURIComponent(shop)}`,
        { method: "POST", body: backendForm },
      );
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        return { ok: false, error: body.error || "Upload failed", slot };
      }
      return { ok: true, error: null, slot };
    } catch (err) {
      return { ok: false, error: describeError(err), slot };
    }
  }

  if (intent === "delete") {
    const slot = formData.get("slot");

    try {
      const res = await fetchWithTimeout(
        `${BACKEND_URL}/api/voice-note/${slot}?shop=${encodeURIComponent(shop)}`,
        { method: "DELETE" },
      );
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        return { ok: false, error: body.error || "Failed to delete voice note", slot };
      }
      return { ok: true, error: null, slot };
    } catch (err) {
      return { ok: false, error: describeError(err), slot };
    }
  }

  const voice_note_confirmation_delay_minutes = Number(
    formData.get("voice_note_confirmation_delay_minutes"),
  );
  const voice_note_delivery_days_after_dispatch = Number(
    formData.get("voice_note_delivery_days_after_dispatch"),
  );

  try {
    const res = await fetchWithTimeout(
      `${BACKEND_URL}/api/settings?shop=${encodeURIComponent(shop)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          voice_note_confirmation_delay_minutes,
          voice_note_delivery_days_after_dispatch,
        }),
      },
    );
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      return { ok: false, error: body.error || "Failed to save settings" };
    }
    return { ok: true, error: null };
  } catch (err) {
    return { ok: false, error: describeError(err) };
  }
};

function VoiceNoteCard({
  slotKey,
  shop,
  backendUrl,
  title,
  description,
  initialEnabled,
  initialExists,
  delayLabel,
  delayValue,
  delayMin,
  delayMax,
  delaySuffix,
  delayHelpText,
  onDelayChange,
}) {
  const shopify = useAppBridge();
  const revalidator = useRevalidator();
  const toggleFetcher = useFetcher();
  const uploadFetcher = useFetcher();
  const deleteFetcher = useFetcher();

  const [enabled, setEnabled] = useState(initialEnabled);
  const [exists, setExists] = useState(initialExists);
  const [isReplacing, setIsReplacing] = useState(false);
  const previousEnabled = useRef(enabled);

  const handleToggle = (checked) => {
    previousEnabled.current = enabled;
    setEnabled(checked);
    toggleFetcher.submit(
      { intent: "toggle", automation: `voice_note_${slotKey}`, enabled: String(checked) },
      { method: "POST" },
    );
  };

  useEffect(() => {
    if (!toggleFetcher.data) return;
    if (toggleFetcher.data.ok) {
      shopify.toast.show("Setting saved");
    } else {
      setEnabled(previousEnabled.current);
      shopify.toast.show(toggleFetcher.data.error || "Failed to save setting", { isError: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [toggleFetcher.data]);

  const handleDrop = (_dropFiles, acceptedFiles) => {
    const file = acceptedFiles[0];
    if (!file) return;

    const fd = new FormData();
    fd.append("intent", "upload");
    fd.append("slot", slotKey);
    fd.append("audio", file);

    uploadFetcher.submit(fd, { method: "POST", encType: "multipart/form-data" });
  };

  useEffect(() => {
    if (!uploadFetcher.data) return;
    if (uploadFetcher.data.ok) {
      shopify.toast.show("Voice note uploaded");
      setExists(true);
      setIsReplacing(false);
      revalidator.revalidate();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uploadFetcher.data]);

  const handleDelete = () => {
    deleteFetcher.submit({ intent: "delete", slot: slotKey }, { method: "POST" });
  };

  useEffect(() => {
    if (!deleteFetcher.data) return;
    if (deleteFetcher.data.ok) {
      shopify.toast.show("Voice note deleted");
      setExists(false);
      revalidator.revalidate();
    } else {
      shopify.toast.show(deleteFetcher.data.error || "Failed to delete voice note", {
        isError: true,
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deleteFetcher.data]);

  const isUploading = uploadFetcher.state !== "idle";
  const isDeleting = deleteFetcher.state !== "idle";
  const isToggling = toggleFetcher.state !== "idle";

  const playbackUrl = `${backendUrl}/api/voice-note/${slotKey}/play?shop=${encodeURIComponent(shop)}`;

  return (
    <Card>
      <BlockStack gap="400">
        <InlineStack align="space-between" blockAlign="center" gap="400">
          <BlockStack gap="050">
            <InlineStack gap="200" blockAlign="center">
              <Text as="span" fontWeight="bold">
                {title}
              </Text>
              <Badge tone={enabled ? "success" : undefined}>{enabled ? "On" : "Off"}</Badge>
            </InlineStack>
            <Text as="p" tone="subdued">
              {description}
            </Text>
          </BlockStack>
          <Checkbox
            label={`Toggle ${title}`}
            labelHidden
            checked={enabled}
            disabled={isToggling}
            onChange={handleToggle}
          />
        </InlineStack>

        {uploadFetcher.data && !uploadFetcher.data.ok && (
          <Banner tone="critical">
            <p>{uploadFetcher.data.error}</p>
          </Banner>
        )}

        {exists && !isReplacing ? (
          <BlockStack gap="300">
            {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
            <audio controls src={playbackUrl} style={{ width: "100%" }} />
            <InlineStack gap="200">
              <Button onClick={() => setIsReplacing(true)} disabled={isUploading || isDeleting}>
                Replace
              </Button>
              <Button
                tone="critical"
                onClick={handleDelete}
                loading={isDeleting}
                disabled={isUploading}
              >
                Delete
              </Button>
            </InlineStack>
          </BlockStack>
        ) : (
          <DropZone
            accept={ACCEPTED_AUDIO_TYPES}
            type="file"
            onDrop={handleDrop}
            disabled={isUploading}
          >
            <DropZone.FileUpload actionHint="MP3, M4A, WAV or OGG. Max 1MB." />
          </DropZone>
        )}

        <RangeSlider
          label={delayLabel}
          min={delayMin}
          max={delayMax}
          step={1}
          value={delayValue}
          onChange={onDelayChange}
          output
          suffix={<Text as="span">{delaySuffix}</Text>}
          helpText={delayHelpText}
        />
      </BlockStack>
    </Card>
  );
}

export default function VoiceNoteSettings() {
  const initial = useLoaderData();
  const saveFetcher = useFetcher();
  const shopify = useAppBridge();

  const [confirmationDelay, setConfirmationDelay] = useState(
    initial.settings?.voice_note_confirmation_delay_minutes ?? 5,
  );
  const [deliveryDays, setDeliveryDays] = useState(
    initial.settings?.voice_note_delivery_days_after_dispatch ?? 2,
  );

  useEffect(() => {
    if (!saveFetcher.data) return;
    if (saveFetcher.data.ok) {
      shopify.toast.show("Setting saved");
    } else if (saveFetcher.data.error) {
      shopify.toast.show(saveFetcher.data.error || "Failed to save setting", { isError: true });
    }
  }, [saveFetcher.data, shopify]);

  const handleSave = () => {
    saveFetcher.submit(
      {
        voice_note_confirmation_delay_minutes: String(confirmationDelay),
        voice_note_delivery_days_after_dispatch: String(deliveryDays),
      },
      { method: "POST" },
    );
  };

  const isSaving = saveFetcher.state !== "idle";

  return (
    <Page
      title="Voice Notes"
      backAction={{ content: "Home", url: "/app" }}
      primaryAction={{
        content: "Save",
        onAction: handleSave,
        loading: isSaving,
      }}
    >
      <BlockStack gap="500">
        {initial.settingsError && (
          <Banner tone="critical" title="Could not load settings">
            <p>{initial.settingsError}</p>
          </Banner>
        )}
        {initial.voiceNoteError && (
          <Banner tone="critical" title="Could not load voice note status">
            <p>{initial.voiceNoteError}</p>
          </Banner>
        )}

        <Banner tone="info">
          <p>
            Record a short voice message in your own voice asking customers to accept their
            delivery. A personal voice note is far more effective at reducing returns than text
            alone. Keep it under 60 seconds.
          </p>
        </Banner>

        <VoiceNoteCard
          slotKey="confirmation"
          shop={initial.shop}
          backendUrl={initial.backendUrl}
          title="After Order Confirmation"
          description="Sent shortly after a customer confirms their order."
          initialEnabled={Boolean(initial.voiceNoteStatus?.confirmation?.enabled)}
          initialExists={Boolean(initial.voiceNoteStatus?.confirmation?.exists)}
          delayLabel="Send after"
          delayValue={confirmationDelay}
          delayMin={1}
          delayMax={60}
          delaySuffix={`${confirmationDelay} min`}
          delayHelpText="How long to wait after confirmation before sending the voice note"
          onDelayChange={setConfirmationDelay}
        />

        <VoiceNoteCard
          slotKey="delivery"
          shop={initial.shop}
          backendUrl={initial.backendUrl}
          title="Before Delivery"
          description="Sent a few days after dispatch, close to when the parcel arrives - the moment customers decide whether to accept it."
          initialEnabled={Boolean(initial.voiceNoteStatus?.delivery?.enabled)}
          initialExists={Boolean(initial.voiceNoteStatus?.delivery?.exists)}
          delayLabel="Days after dispatch"
          delayValue={deliveryDays}
          delayMin={1}
          delayMax={7}
          delaySuffix={`${deliveryDays} day${deliveryDays === 1 ? "" : "s"}`}
          delayHelpText="How many days after dispatch to send the voice note"
          onDelayChange={setDeliveryDays}
        />

        <Button variant="primary" onClick={handleSave} loading={isSaving}>
          Save
        </Button>
      </BlockStack>
    </Page>
  );
}
