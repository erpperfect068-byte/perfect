<template>
  <div class="flex min-h-screen bg-app-bg">
    <AppSidebar class="sticky top-0 h-screen shrink-0" />
    <div class="flex min-w-0 flex-1 flex-col">
      <slot />
    </div>
  </div>
</template>
