<template>
  <div class="relative flex min-h-screen items-center justify-center overflow-hidden bg-app-bg px-4 py-10">
    <div
      class="pointer-events-none absolute inset-0 opacity-70"
      style="background:
        radial-gradient(circle at 20% 20%, rgba(141,198,63,0.22), transparent 42%),
        radial-gradient(circle at 80% 80%, rgba(96,128,48,0.18), transparent 40%),
        linear-gradient(160deg, #F7F8F5 0%, #E6F3CE 100%);"
    />
    <div class="relative z-10 w-full max-w-md">
      <slot />
    </div>
  </div>
</template>
