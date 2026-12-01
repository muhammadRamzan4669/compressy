<script lang="ts">
  import favicon from "#lib/assets/favicon.svg";
  import type { LayoutProps } from "./$types";
  import { navigating, page } from "$app/state";
  import "./layout.css";
  import { ModeWatcher, toggleMode } from "mode-watcher";
  import Button from "#lib/components/ui/button/button.svelte";
  import SunIcon from "@lucide/svelte/icons/sun";
  import MoonIcon from "@lucide/svelte/icons/moon";
  import * as NavigationMenu from "#lib/components/ui/navigation-menu/index.ts";

  let { children }: LayoutProps = $props();
</script>

<NavigationMenu.Root>
  <NavigationMenu.List>
    <NavigationMenu.Item>
      <NavigationMenu.Link href="/">Home</NavigationMenu.Link>
    </NavigationMenu.Item>

    <NavigationMenu.Item>
      <NavigationMenu.Link href="/about">About</NavigationMenu.Link>
    </NavigationMenu.Item>

    <NavigationMenu.Item>
      <Button size="icon" onclick={toggleMode}>
        <SunIcon class="scale-100 dark:scale-0" />
        <MoonIcon class="scale-0 dark:scale-100 absolute" />
      </Button>
    </NavigationMenu.Item>
  </NavigationMenu.List>
</NavigationMenu.Root>

<svelte:head>
  <link rel="icon" href={favicon} />
</svelte:head>

<ModeWatcher />

{@render children()}

<style>
  nav {
    display: flex;
    gap: 10px;
    border: 2px solid black;
    padding: 10px;
  }
</style>
