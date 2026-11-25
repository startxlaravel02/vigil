<script setup>
import BaseButton from '@/components/base/BaseButton.vue';
import AuthLayout from './AuthLayout.vue';
</script>

<template>
  <AuthLayout title="Page not found" sub="The page you are looking for does not exist or was moved.">
    <BaseButton to="/overview" variant="primary" block>Go to overview</BaseButton>
  </AuthLayout>
</template>
