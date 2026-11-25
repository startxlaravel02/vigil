<script setup>
import { ref, watch, onMounted, onBeforeUnmount, shallowRef } from 'vue';
import echarts from './echarts';
import { palette, baseOption, merge } from './theme';

const props = defineProps({ option: { type: Object, required: true }, height: { type: [Number, String], default: 240 }, label: String });
const emit = defineEmits(['click']);
const el = ref(null);
const chart = shallowRef(null);
let observer;
let themeObserver;

function render() {
  if (!chart.value) return;
  const p = palette();
  try {
    chart.value.setOption(merge(baseOption(p), props.option), true);
  } catch (err) {
    console.error('[BaseChart] failed to render option', err);
  }
}

onMounted(() => {
  chart.value = echarts.init(el.value, null, { renderer: 'canvas' });
  chart.value.on('click', (e) => emit('click', e));
  render();
  observer = new ResizeObserver(() => chart.value?.resize());
  observer.observe(el.value);
  themeObserver = new MutationObserver(render);
  themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
});

onBeforeUnmount(() => {
  observer?.disconnect();
  themeObserver?.disconnect();
  chart.value?.dispose();
});

watch(() => props.option, render, { deep: true });

defineExpose({ getInstance: () => chart.value });
</script>

<template>
  <div ref="el" role="img" :aria-label="label" :style="{ height: typeof height === 'number' ? `${height}px` : height, width: '100%' }" />
</template>
