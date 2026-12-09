<script lang="ts">
  import { applyAction, deserialize } from "$app/forms";
  import * as Empty from "#lib/components/ui/empty/index.js";
  import * as Field from "#lib/components/ui/field/index.ts";
  import * as Card from "#lib/components/ui/card/index.ts";
  import Button from "#lib/components/ui/button/button.svelte";
  import { Badge } from "#lib/components/ui/badge/index.ts";
  import { Progress } from "#lib/components/ui/progress/index.ts";
  import { Separator } from "#lib/components/ui/separator/index.ts";
  import { Slider } from "#lib/components/ui/slider/index.ts";
  import { refreshAll } from "$app/navigation";

  type Result = {
    success: boolean;
    url?: string;
    name?: string;
    originalBytes?: number;
    compressedBytes?: number;
    quality?: number;
    width?: number;
    height?: number;
  };

  let resultData = $state<Result | null>(null);
  let errorMsg = $state<string | null>(null);

  let formEl: HTMLFormElement | undefined = $state();
  let fileInput: HTMLInputElement | undefined = $state();
  let progress = $state(0);
  let phase = $state<"idle" | "uploading" | "compressing">("idle");
  let fileName = $state("");
  let hasFile = $state(false);
  let quality = $state(75);

  function openPicker() {
    fileInput?.click();
  }

  function formatBytes(bytes?: number) {
    if (bytes == null) return "—";
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }

  function savingsPercent(orig?: number, comp?: number) {
    if (!orig || comp == null) return null;
    return Math.round(((orig - comp) / orig) * 100);
  }

  function upload(e: SubmitEvent) {
    e.preventDefault();
    const form = e.currentTarget as HTMLFormElement;
    if (!fileInput?.files?.length) return;

    errorMsg = null;
    fileName = fileInput.files[0].name;
    progress = 0;
    phase = "uploading";

    const xhr = new XMLHttpRequest();
    xhr.open("POST", form.action);
    xhr.setRequestHeader("x-svelte-action", "true");

    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable) progress = (ev.loaded / ev.total) * 100;
    };

    xhr.upload.onload = () => (phase = "compressing");

    xhr.onload = async () => {
      try {
        const result = deserialize(xhr.responseText);
        if (result.type === "success") {
          resultData = result.data as Result;
          await refreshAll();
        } else if (result.type === "failure") {
          errorMsg = (result.data?.error as string) ?? "Compression failed.";
        }
        await applyAction(result);
      } catch (err) {
        console.error(err);
        errorMsg = "Unexpected error while compressing image.";
      } finally {
        phase = "idle";
      }
    };

    xhr.onerror = xhr.ontimeout = () => {
      phase = "idle";
      errorMsg = "Upload failed.";
    };

    xhr.send(new FormData(form));
  }
</script>

<main class="flex flex-col flex-1">
  <div class="grid grid-cols-1 lg:grid-cols-12 gap-6 p-6 md:p-10 flex-1 items-start">
    <form
      bind:this={formEl}
      method="POST"
      enctype="multipart/form-data"
      class="lg:col-span-7 flex flex-col gap-4"
      action="?/create"
      onsubmit={upload}
    >
      <input
        bind:this={fileInput}
        name="image"
        type="file"
        accept="image/*"
        class="hidden"
        onchange={() => {
          hasFile = Boolean(fileInput?.files?.length);
          if (hasFile) formEl?.requestSubmit();
        }}
      />
      <input type="hidden" name="quality" value={quality} />

      <Empty.Root
        onclick={openPicker}
        class="border hover:border-primary transition-all cursor-pointer"
      >
        <Empty.Header>
          <Empty.Title>Upload your image</Empty.Title>
          <Empty.Description>
            Encodes any image to baseline JPEG (.jpg) using 4:2:0 subsampling, DCT, quantization, zig-zag RLE &amp; Huffman coding
          </Empty.Description>
        </Empty.Header>
        <Empty.Content>
          <Button
            type="button"
            size="sm"
            onclick={(e: MouseEvent) => {
              e.stopPropagation();
              openPicker();
            }}
          >
            Choose image
          </Button>
        </Empty.Content>
      </Empty.Root>

      <Card.Root>
        <Card.Content class="pt-6 space-y-4">
          <Field.Field>
            <div class="flex items-center justify-between gap-2">
              <Field.Label>JPEG Quality</Field.Label>
              <Badge variant="secondary" class="font-mono tabular-nums">
                {quality} / 100
              </Badge>
            </div>
            <Slider
              type="single"
              bind:value={quality}
              min={1}
              max={100}
              step={1}
              disabled={phase !== "idle"}
            />
            <Field.Description>
              Lower quality discards more high-frequency DCT details for smaller .jpg files.
            </Field.Description>
          </Field.Field>

          {#if hasFile}
            <div class="flex items-center justify-between gap-3 pt-1">
              <span class="text-xs text-muted-foreground truncate">
                Selected: {fileName}
              </span>
              <Button type="submit" size="sm" variant="secondary" disabled={phase !== "idle"}>
                Re-compress at {quality}
              </Button>
            </div>
          {/if}
        </Card.Content>
      </Card.Root>

      {#if phase !== "idle"}
        <Field.Field>
          <Field.Label>
            {fileName}
            {phase === "compressing" ? "(encoding .jpg…)" : "(uploading…)"}
          </Field.Label>
          <Progress value={progress} />
        </Field.Field>
      {/if}

      {#if errorMsg}
        <p class="text-sm text-destructive">{errorMsg}</p>
      {/if}
    </form>

    {#if resultData?.url}
      {@const saved = savingsPercent(resultData.originalBytes, resultData.compressedBytes)}
      <Card.Root class="lg:col-span-5">
        <Card.Header>
          <div class="flex items-center justify-between gap-2">
            <Card.Title class="truncate">{resultData.name}</Card.Title>
            {#if saved !== null}
              <Badge variant={saved >= 0 ? "default" : "secondary"} class="tabular-nums">
                {saved >= 0 ? `${saved}% smaller` : `${Math.abs(saved)}% larger`}
              </Badge>
            {/if}
          </div>
          <Card.Description class="font-mono text-xs tabular-nums">
            {resultData.width}×{resultData.height} · Quality {resultData.quality}
          </Card.Description>
        </Card.Header>

        <Card.Content class="space-y-4">
          <div class="overflow-hidden border bg-muted/30 flex items-center justify-center max-h-72">
            <img
              src={resultData.url}
              alt={resultData.name ?? "Compressed JPEG preview"}
              class="max-h-72 w-auto object-contain"
            />
          </div>

          <Separator />

          <div class="grid grid-cols-2 gap-3 text-sm">
            <div>
              <p class="text-xs text-muted-foreground">Original</p>
              <p class="font-mono font-medium tabular-nums">
                {formatBytes(resultData.originalBytes)}
              </p>
            </div>
            <div>
              <p class="text-xs text-muted-foreground">Compressed (.jpg)</p>
              <p class="font-mono font-medium tabular-nums">
                {formatBytes(resultData.compressedBytes)}
              </p>
            </div>
          </div>
        </Card.Content>

        <Card.Footer>
          <Button href={resultData.url} download={resultData.name} class="w-full">
            Download .jpg
          </Button>
        </Card.Footer>
      </Card.Root>
    {/if}
  </div>
</main>
