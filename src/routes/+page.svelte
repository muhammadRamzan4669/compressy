<script lang="ts">
  import { deserialize } from "$app/forms";
  import * as Empty from "#lib/components/ui/empty/index.js";
  import * as Field from "#lib/components/ui/field/index.ts";
  import * as Card from "#lib/components/ui/card/index.ts";
  import Button from "#lib/components/ui/button/button.svelte";
  import { Badge } from "#lib/components/ui/badge/index.ts";
  import { Progress } from "#lib/components/ui/progress/index.ts";
  import { Separator } from "#lib/components/ui/separator/index.ts";
  import { Slider } from "#lib/components/ui/slider/index.ts";
  import { refreshAll } from "$app/navigation";
  import { cn } from "#lib/utils.ts";
  import { createZip } from "#lib/zip.ts";
  import ImageUpIcon from "@lucide/svelte/icons/image-up";
  import type { CompressedResult } from "./+page.server.ts";

  type ActionSuccessData = {
    success?: boolean;
    results?: CompressedResult[];
  };

  let results = $state<CompressedResult[]>([]);
  let errorMsg = $state<string | null>(null);

  let formEl: HTMLFormElement | undefined = $state();
  let fileInput: HTMLInputElement | undefined = $state();
  let progress = $state(0);
  let phase = $state<"idle" | "uploading" | "compressing">("idle");
  let currentFileName = $state("");
  let currentIndex = $state(0);
  let selectedFiles = $state<File[]>([]);
  let quality = $state(75);
  let downloadingAll = $state(false);
  let downloadingZip = $state(false);
  let isDragging = $state(false);
  let pendingNotice: string | null = null;

  const IMAGE_EXT_RE = /\.(jpe?g|png|gif|webp|avif|bmp|tiff?|svg|heic|heif|ico)$/i;

  const succeededResults = $derived(
    results.filter((r): r is Extract<CompressedResult, { ok: true }> => r.ok),
  );

  const totalOriginalBytes = $derived(
    succeededResults.reduce((sum, item) => sum + item.originalBytes, 0),
  );

  const totalCompressedBytes = $derived(
    succeededResults.reduce((sum, item) => sum + item.compressedBytes, 0),
  );

  function openPicker() {
    if (phase !== "idle") return;
    fileInput?.click();
  }

  function isFileDrag(e: DragEvent): boolean {
    const dt = e.dataTransfer;
    if (!dt) return false;
    if (dt.files && dt.files.length > 0) return true;
    if (dt.items && Array.from(dt.items).some((item) => item.kind === "file")) {
      return true;
    }
    if (dt.types) {
      const types = Array.from(dt.types);
      if (types.includes("Files") || types.includes("application/x-moz-file")) {
        return true;
      }
    }
    return false;
  }

  function isImageFile(file: File): boolean {
    if (file.type.startsWith("image/")) return true;
    return (
      (file.type === "" || file.type === "application/octet-stream") &&
      IMAGE_EXT_RE.test(file.name)
    );
  }

  function extractDroppedFiles(dt: DataTransfer | null): {
    files: File[];
    skippedDirs: number;
  } {
    if (!dt) return { files: [], skippedDirs: 0 };

    if (dt.items && dt.items.length > 0) {
      const files: File[] = [];
      let skippedDirs = 0;

      for (const item of Array.from(dt.items)) {
        if (item.kind !== "file") continue;
        const entry = item.webkitGetAsEntry?.();
        if (entry?.isDirectory) {
          skippedDirs++;
          continue;
        }
        const file = item.getAsFile();
        if (file) files.push(file);
      }

      if (files.length > 0 || skippedDirs > 0) {
        return { files, skippedDirs };
      }
    }

    return { files: Array.from(dt.files), skippedDirs: 0 };
  }

  function handleIncomingFiles(files: File[], extraSkipped = 0) {
    if (phase !== "idle") return;
    if (files.length === 0 && extraSkipped === 0) return;

    const validImages = files.filter(isImageFile);
    const skippedCount = extraSkipped + (files.length - validImages.length);

    if (validImages.length === 0) {
      errorMsg = "Please drop or select valid image files (e.g. PNG, JPG, WebP, AVIF).";
      return;
    }

    pendingNotice =
      skippedCount > 0
        ? `Skipped ${skippedCount} non-image ${skippedCount === 1 ? "item" : "items"}.`
        : null;
    selectedFiles = validImages;
    formEl?.requestSubmit();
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

  function uploadSingleFile(
    actionUrl: string,
    file: File,
    chosenQuality: number,
  ): Promise<CompressedResult[]> {
    return new Promise((resolve, reject) => {
      const fd = new FormData();
      fd.append("image", file);
      fd.append("quality", String(chosenQuality));

      const xhr = new XMLHttpRequest();
      xhr.open("POST", actionUrl);
      xhr.setRequestHeader("x-svelte-action", "true");

      xhr.upload.onprogress = (ev) => {
        if (ev.lengthComputable) progress = (ev.loaded / ev.total) * 100;
      };

      xhr.upload.onload = () => {
        progress = 100;
        phase = "compressing";
      };

      xhr.onload = () => {
        try {
          const result = deserialize(xhr.responseText);
          if (result.type === "success") {
            const payload = result.data as ActionSuccessData | undefined;
            resolve(payload?.results ?? []);
          } else if (result.type === "failure") {
            resolve([
              {
                ok: false,
                name: file.name,
                error: (result.data?.error as string) ?? "Compression failed.",
              },
            ]);
          } else {
            resolve([{ ok: false, name: file.name, error: "Unexpected response." }]);
          }
        } catch (err) {
          reject(err);
        }
      };

      xhr.onerror = xhr.ontimeout = () => {
        resolve([{ ok: false, name: file.name, error: "Network upload failed." }]);
      };

      xhr.send(fd);
    });
  }

  async function upload(e: SubmitEvent) {
    e.preventDefault();
    const form = e.currentTarget as HTMLFormElement;
    if (!selectedFiles.length) return;

    errorMsg = pendingNotice;
    pendingNotice = null;
    results = [];
    const chosenQuality = quality;
    const filesToProcess = [...selectedFiles];

    try {
      for (let i = 0; i < filesToProcess.length; i++) {
        const file = filesToProcess[i];
        currentIndex = i + 1;
        currentFileName = file.name;
        progress = 0;
        phase = "uploading";

        const itemResults = await uploadSingleFile(form.action, file, chosenQuality);
        results = [...results, ...itemResults];
      }
      await refreshAll();
    } catch (err) {
      console.error(err);
      errorMsg = "Unexpected error while compressing images.";
    } finally {
      phase = "idle";
      currentIndex = 0;
    }
  }

  async function fetchItemBlob(url: string): Promise<Blob> {
    const res = await fetch(url, { cache: "no-store" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.blob();
  }

  function triggerBlobDownload(blob: Blob, filename: string) {
    const blobUrl = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = blobUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(blobUrl), 60_000);
  }

  function triggerIframeDownload(url: string) {
    const iframe = document.createElement("iframe");
    iframe.style.display = "none";
    iframe.src = url;
    document.body.appendChild(iframe);
    setTimeout(() => iframe.remove(), 60_000);
  }

  async function downloadAll() {
    if (downloadingAll) return;
    downloadingAll = true;
    errorMsg = null;

    try {
      const items = succeededResults.filter((item) => Boolean(item.url));
      const fetched = await Promise.allSettled(
        items.map(async (item) => ({
          item,
          blob: await fetchItemBlob(item.url!),
        })),
      );

      for (let i = 0; i < fetched.length; i++) {
        const res = fetched[i];
        if (res.status === "fulfilled") {
          triggerBlobDownload(res.value.blob, res.value.item.name);
        } else {
          triggerIframeDownload(items[i].url!);
        }
        if (i < fetched.length - 1) {
          await new Promise((r) => setTimeout(r, 150));
        }
      }
    } finally {
      downloadingAll = false;
    }
  }

  async function downloadZip() {
    if (downloadingZip) return;
    downloadingZip = true;
    errorMsg = null;

    try {
      const items = succeededResults.filter((item) => Boolean(item.url));
      const entries = await Promise.all(
        items.map(async (item) => {
          const blob = await fetchItemBlob(item.url!);
          return {
            name: item.name,
            data: new Uint8Array(await blob.arrayBuffer()),
          };
        }),
      );
      const zipBytes = createZip(entries);
      triggerBlobDownload(
        new Blob([zipBytes], { type: "application/zip" }),
        "compressed-images.zip",
      );
    } catch (err) {
      console.error(err);
      errorMsg = "Could not build .zip archive; try Download all (.jpg).";
    } finally {
      downloadingZip = false;
    }
  }
</script>

<svelte:window
  ondragover={(e) => {
    if (isFileDrag(e)) {
      e.preventDefault();
      isDragging = false;
      if (e.dataTransfer) e.dataTransfer.dropEffect = "none";
    }
  }}
  ondragleave={(e) => {
    if (!e.relatedTarget) {
      isDragging = false;
    }
  }}
  ondrop={(e) => {
    if (isFileDrag(e)) {
      e.preventDefault();
      isDragging = false;
    }
  }}
  ondragend={() => {
    isDragging = false;
  }}
/>

<main class="flex flex-col flex-1">
  <div
    class={results.length > 0
      ? "grid grid-cols-1 lg:grid-cols-12 gap-6 p-6 md:p-10 flex-1 items-start"
      : "grid grid-cols-1 lg:grid-cols-12 gap-6 p-6 md:p-10 flex-1"}
  >
    <form
      bind:this={formEl}
      method="POST"
      enctype="multipart/form-data"
      class={results.length > 0
        ? "lg:col-span-5 flex flex-col gap-4"
        : "lg:col-span-12 flex flex-col gap-4"}
      action="?/create"
      onsubmit={upload}
    >
      <input
        bind:this={fileInput}
        name="image"
        type="file"
        accept="image/*"
        multiple
        class="hidden"
        onchange={() => {
          const picked = fileInput?.files ? Array.from(fileInput.files) : [];
          if (fileInput) fileInput.value = "";
          handleIncomingFiles(picked);
        }}
      />

      <Empty.Root
        onclick={openPicker}
        ondragenter={(e: DragEvent) => {
          if (!isFileDrag(e)) return;
          e.preventDefault();
          e.stopPropagation();
          if (phase === "idle") isDragging = true;
        }}
        ondragover={(e: DragEvent) => {
          if (!isFileDrag(e)) return;
          e.preventDefault();
          e.stopPropagation();
          if (e.dataTransfer) {
            e.dataTransfer.dropEffect = phase === "idle" ? "copy" : "none";
          }
          isDragging = phase === "idle";
        }}
        ondragleave={(e: DragEvent) => {
          const next = e.relatedTarget as Node | null;
          if (!next || !(e.currentTarget as HTMLElement).contains(next)) {
            isDragging = false;
          }
        }}
        ondrop={(e: DragEvent) => {
          if (!isFileDrag(e)) return;
          e.preventDefault();
          e.stopPropagation();
          isDragging = false;
          if (phase !== "idle") return;
          const { files, skippedDirs } = extractDroppedFiles(e.dataTransfer);
          handleIncomingFiles(files, skippedDirs);
        }}
        class={cn(
          "border transition-all",
          phase === "idle"
            ? "hover:border-primary cursor-pointer"
            : "opacity-60 cursor-not-allowed",
          isDragging && "border-primary bg-primary/10 [&_*]:pointer-events-none",
        )}
      >
        <Empty.Header>
          <Empty.Media variant="icon">
            <ImageUpIcon />
          </Empty.Media>
          <Empty.Title>
            {isDragging ? "Drop images here" : "Upload your images"}
          </Empty.Title>
          <Empty.Description>
            {isDragging
              ? "Release to upload and compress"
              : "Drag and drop images here, or click to browse"}
          </Empty.Description>
        </Empty.Header>
        <Empty.Content>
          <Button
            type="button"
            size="sm"
            disabled={phase !== "idle"}
            onclick={(e: MouseEvent) => {
              e.stopPropagation();
              openPicker();
            }}
          >
            Choose images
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

          {#if selectedFiles.length > 0}
            <div class="flex items-center justify-between gap-3 pt-1">
              <span class="text-xs text-muted-foreground truncate">
                {selectedFiles.length === 1
                  ? `Selected: ${selectedFiles[0].name}`
                  : `${selectedFiles.length} images selected`}
              </span>
              <Button type="submit" size="sm" disabled={phase !== "idle"}>
                Re-compress {selectedFiles.length === 1 ? "" : `${selectedFiles.length} `}at {quality}
              </Button>
            </div>
          {/if}
        </Card.Content>
      </Card.Root>

      {#if phase !== "idle"}
        <Field.Field>
          <Field.Label class="truncate">
            {selectedFiles.length > 1 ? `[${currentIndex}/${selectedFiles.length}] ` : ""}
            {currentFileName}
            {phase === "compressing" ? "(encoding .jpg…)" : "(uploading…)"}
          </Field.Label>
          <Progress value={progress} />
        </Field.Field>
      {/if}

      {#if errorMsg}
        <p class="text-sm text-destructive">{errorMsg}</p>
      {/if}
    </form>

    {#if results.length > 0}
      {#snippet savingsBadge(saved: number)}
        <Badge variant="secondary" class="tabular-nums">
          {saved >= 0 ? `${saved}% smaller` : `${Math.abs(saved)}% larger`}
        </Badge>
      {/snippet}

      <div class="lg:col-span-7 space-y-4">
        {#if succeededResults.length > 1}
          {@const totalSaved = savingsPercent(totalOriginalBytes, totalCompressedBytes)}
          <Card.Root>
            <Card.Header>
              <div class="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <Card.Title>Batch Summary ({succeededResults.length} images)</Card.Title>
                  <Card.Description class="font-mono text-xs tabular-nums pt-1">
                    {formatBytes(totalOriginalBytes)} → {formatBytes(totalCompressedBytes)}
                  </Card.Description>
                </div>
                <div class="flex flex-wrap items-center gap-2">
                  {#if totalSaved !== null}
                    {@render savingsBadge(totalSaved)}
                  {/if}
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={downloadingZip || downloadingAll}
                    onclick={downloadZip}
                  >
                    {downloadingZip ? "Zipping…" : "Download .zip"}
                  </Button>
                  <Button
                    size="sm"
                    disabled={downloadingAll || downloadingZip}
                    onclick={downloadAll}
                  >
                    {downloadingAll ? "Downloading…" : "Download all (.jpg)"}
                  </Button>
                </div>
              </div>
            </Card.Header>
          </Card.Root>
        {/if}

        <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
          {#each results as item, i (`${item.name}-${i}`)}
            {#if item.ok}
              {@const saved = savingsPercent(item.originalBytes, item.compressedBytes)}
              <Card.Root>
                <Card.Header>
                  <Card.Title class="min-w-0 truncate text-sm">{item.name}</Card.Title>
                  <Card.Description class="min-w-0 font-mono text-xs tabular-nums">
                    {item.width}×{item.height}
                  </Card.Description>
                  {#if saved !== null}
                    <Card.Action>
                      {@render savingsBadge(saved)}
                    </Card.Action>
                  {/if}
                </Card.Header>

                <Card.Content class="space-y-4">
                  {#if item.url}
                    <div class="overflow-hidden border bg-muted/30 flex items-center justify-center h-48">
                      <img
                        src={item.url}
                        alt={item.name}
                        class="max-h-48 w-auto object-contain"
                      />
                    </div>
                  {/if}

                  <Separator />

                  <div class="grid grid-cols-2 gap-3 text-sm">
                    <div>
                      <p class="text-xs text-muted-foreground">Original</p>
                      <p class="font-mono font-medium tabular-nums">
                        {formatBytes(item.originalBytes)}
                      </p>
                    </div>
                    <div>
                      <p class="text-xs text-muted-foreground">Compressed (.jpg)</p>
                      <p class="font-mono font-medium tabular-nums">
                        {formatBytes(item.compressedBytes)}
                      </p>
                    </div>
                  </div>
                </Card.Content>

                {#if item.url}
                  <Card.Footer>
                    <Button href={item.url} download={item.name} class="w-full">
                      Download .jpg
                    </Button>
                  </Card.Footer>
                {/if}
              </Card.Root>
            {:else}
              <Card.Root class="border-destructive/40">
                <Card.Header>
                  <div class="flex items-center justify-between gap-2">
                    <Card.Title class="truncate text-sm">{item.name}</Card.Title>
                    <Badge variant="destructive">Failed</Badge>
                  </div>
                  <Card.Description>{item.error}</Card.Description>
                </Card.Header>
              </Card.Root>
            {/if}
          {/each}
        </div>
      </div>
    {/if}
  </div>
</main>
