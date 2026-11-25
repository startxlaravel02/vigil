import * as echarts from 'echarts/core';
import { LineChart, BarChart, PieChart, MapChart, ScatterChart, EffectScatterChart } from 'echarts/charts';
import { GridComponent, TooltipComponent, LegendComponent, DatasetComponent, MarkAreaComponent, MarkLineComponent, GeoComponent, VisualMapComponent } from 'echarts/components';
import { CanvasRenderer } from 'echarts/renderers';

echarts.use([
  LineChart, BarChart, PieChart, MapChart, ScatterChart, EffectScatterChart,
  GridComponent, TooltipComponent, LegendComponent, DatasetComponent, MarkAreaComponent, MarkLineComponent, GeoComponent, VisualMapComponent,
  CanvasRenderer,
]);

export default echarts;
