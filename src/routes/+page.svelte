<script lang="ts">
  import { applyAction, deserialize, enhance } from "$app/forms";
  import * as Empty from "#lib/components/ui/empty/index.js";
  import * as Field from "#lib/components/ui/field/index.ts";
  import Button from "#lib/components/ui/button/button.svelte";
  import { Progress } from "#lib/components/ui/progress/index.ts";
  import { refreshAll } from "$app/navigation";

  type Result = { success: boolean; url?: string; name?: string };

  let resultData = $state<Result | null>(null);

  let fileInput: HTMLInputElement | undefined = $state();
  let progress = $state(0);
  let phase = $state<"idle" | "uploading" | "compressing">("idle");
  let fileName = $state("");

  function openPicker() {
    fileInput?.click();
  }

  function upload(e: SubmitEvent) {
    e.preventDefault();
    const form = e.currentTarget as HTMLFormElement;

    fileName = fileInput?.files?.[0]?.name ?? "";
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
        }
        await applyAction(result);
      } catch (err) {
        console.error(err);
      } finally {
        phase = "idle";
      }
    };

    xhr.onerror = xhr.ontimeout = () => (phase = "idle");

    xhr.send(new FormData(form));
  }
</script>

<main class="flex flex-col flex-1">
  <div class="flex p-10 gap-2 flex-1">
    <form
      method="POST"
      enctype="multipart/form-data"
      class="flex-7 flex flex-col"
      action="?/create"
      onsubmit={upload}
    >
      <input
        bind:this={fileInput}
        name="image"
        type="file"
        class="hidden"
        alt="upload any image"
        onchange={(e) => e.currentTarget.form?.requestSubmit()}
      />

      <Empty.Root
        onclick={() => openPicker()}
        class="border hover:border-primary transition-all"
      >
        <Empty.Header>
          <Empty.Title>Upload your file</Empty.Title>
          <Empty.Description>
            Upload and see your file compressing in realtime
          </Empty.Description>
        </Empty.Header>
        <Empty.Content>
          <Button onclick={() => openPicker()} size="sm">Upload</Button>
        </Empty.Content>
      </Empty.Root>
    </form>

    {#if resultData?.url}
      <div class="flex flex-3 flex-col p-2">
        <div class="flex justify-between">
          <p>{resultData.name}</p>
          <Button href={resultData.url} download>Download</Button>
        </div>
      </div>
    {/if}
  </div>

  {#if phase != "idle"}
    <Field.Field class="p-10 pt-0">
      <Field.Label>
        {fileName}
        {phase === "compressing" ? "(compressing…)" : ""}
      </Field.Label>

      <Progress value={progress} />
    </Field.Field>
  {/if}
</main>

<style>
</style>
