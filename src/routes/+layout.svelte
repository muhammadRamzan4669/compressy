<script lang="ts">
  import favicon from "#lib/assets/favicon.svg";
  import type { LayoutProps } from "./$types";
  import "./layout.css";
  import { ModeWatcher, toggleMode } from "mode-watcher";
  import Button from "#lib/components/ui/button/button.svelte";
  import SunIcon from "@lucide/svelte/icons/sun";
  import MoonIcon from "@lucide/svelte/icons/moon";
  import { browser, dev } from "$app/env";
  import { page } from "$app/state";
  import * as NavigationMenu from "#lib/components/ui/navigation-menu/index.ts";
  import { inject, pageview } from "@vercel/analytics";

  let { children }: LayoutProps = $props();

  if (browser) {
    inject(
      {
        mode: dev ? "development" : "production",
        basePath: import.meta.env.VITE_VERCEL_OBSERVABILITY_BASEPATH,
        disableAutoTrack: true,
        framework: "sveltekit",
      },
      import.meta.env.VITE_VERCEL_OBSERVABILITY_CLIENT_CONFIG,
    );
  }

  $effect(() => {
    const routeId = page.route.id;
    const pathname = page.url.pathname;
    if (routeId) {
      pageview({ route: routeId, path: pathname });
    }
  });
</script>

<header class="flex justify-center">
  <NavigationMenu.Root>
    <NavigationMenu.List>
      <!-- <NavigationMenu.Item>
        <NavigationMenu.Link href="/">Home</NavigationMenu.Link>
      </NavigationMenu.Item> -->

      <NavigationMenu.Item>
        <Button size="icon" onclick={toggleMode}>
          <SunIcon class="dark:scale-0" />
          <MoonIcon class="scale-0 dark:scale-100 absolute" />
        </Button>
      </NavigationMenu.Item>
    </NavigationMenu.List>
  </NavigationMenu.Root>
</header>
<svelte:head>
  <link rel="icon" href={favicon} />
</svelte:head>

<ModeWatcher />

{@render children()}
