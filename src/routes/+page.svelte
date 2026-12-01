<script lang="ts">
  import { enhance } from "$app/forms";
  import * as Empty from "#lib/components/ui/empty/index.js";
  import * as Field from "#lib/components/ui/field/index.ts"
  import Button from "#lib/components/ui/button/button.svelte";
  import {Progress} from "#lib/components/ui/progress/index.ts"

  let fileInput: HTMLInputElement | undefined = $state();

  function openPicker() {
    fileInput?.click();
  }
</script>

<form method="POST" enctype="multipart/form-data" use:enhance class="p-10" action="?/create">
  <input
    bind:this={fileInput}
    name="image"
    type="file"
    class="hidden"
    alt="upload any image"
    onchange={(e) => e.currentTarget.form?.requestSubmit()}
  />

  <Empty.Root onclick={()=>openPicker()} class="border border-dashed hover:border-primary transition-all">
    <Empty.Header>
      <Empty.Title>Upload your file</Empty.Title>
      <Empty.Description>
        Upload and see your file compressing in realtime
      </Empty.Description>
    </Empty.Header>
    <Empty.Content>
      <Button onclick={() => openPicker()}  size="sm">
        Upload
      </Button>
    </Empty.Content>
  </Empty.Root>
</form>

<Field.Field>
  <Field.Label >
    Upload Progress
  </Field.Label>

  <Progress value={50}/>
  
</Field.Field>


<style>
</style>
