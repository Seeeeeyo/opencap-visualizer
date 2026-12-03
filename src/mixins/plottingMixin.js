export default {
  methods: {
  // Plotting methods
  openPlottingDialog() {
    this.showPlottingDialog = true;
    this.$nextTick(() => {
      this.initializePlotChart();
    });
  },
  
  async initializePlotChart() {
    if (!(this.$refs.realtimePlotDialog && this.$refs.realtimePlotDialog.$refs && this.$refs.realtimePlotDialog.$refs.plotChart ? this.$refs.realtimePlotDialog.$refs.plotChart : this.$refs.plotChart)) {
      console.warn('plotChart ref not found');
      return;
    }
  
    console.log('Initializing plot chart:', {
      canvasElement: (this.$refs.realtimePlotDialog && this.$refs.realtimePlotDialog.$refs && this.$refs.realtimePlotDialog.$refs.plotChart ? this.$refs.realtimePlotDialog.$refs.plotChart : this.$refs.plotChart),
      canvasSize: {
        width: (this.$refs.realtimePlotDialog && this.$refs.realtimePlotDialog.$refs && this.$refs.realtimePlotDialog.$refs.plotChart ? this.$refs.realtimePlotDialog.$refs.plotChart : this.$refs.plotChart).offsetWidth,
        height: (this.$refs.realtimePlotDialog && this.$refs.realtimePlotDialog.$refs && this.$refs.realtimePlotDialog.$refs.plotChart ? this.$refs.realtimePlotDialog.$refs.plotChart : this.$refs.plotChart).offsetHeight
      }
    });
  
    const Chart = await import('chart.js/auto');
  
    this.plotChart = new Chart.default((this.$refs.realtimePlotDialog && this.$refs.realtimePlotDialog.$refs && this.$refs.realtimePlotDialog.$refs.plotChart ? this.$refs.realtimePlotDialog.$refs.plotChart : this.$refs.plotChart), {
      type: 'line',
      data: this.plotData,
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: {
            display: this.plotSettings.showLegend,
            labels: {
              color: '#ffffff',
              font: {
                size: 12
              }
            }
          },
          title: {
            display: true,
            text: this.getPlotTitle(),
            color: '#ffffff',
            font: {
              size: 16,
              weight: 'bold'
            }
          }
        },
        scales: {
          x: {
            display: true,
            title: {
              display: true,
              text: 'Time (s)',
              color: '#ffffff',
              font: {
                size: 14,
                weight: 'bold'
              }
            },
            grid: {
              display: this.plotSettings.showGrid,
              color: 'rgba(255, 255, 255, 0.1)'
            },
            ticks: {
              color: '#ffffff',
              font: {
                size: 12
              }
            }
          },
          y: {
            display: true,
            title: {
              display: true,
              text: this.getYAxisLabel(),
              color: '#ffffff',
              font: {
                size: 14,
                weight: 'bold'
              }
            },
            grid: {
              display: this.plotSettings.showGrid,
              color: 'rgba(255, 255, 255, 0.1)'
            },
            ticks: {
              color: '#ffffff',
              font: {
                size: 12
              }
            }
          }
        },
        animation: {
          duration: 0
        },
        interaction: {
          intersect: false
        },
        backgroundColor: '#1e1e1e'
      }
    });
  
    console.log('Chart created successfully:', {
      chartExists: !!this.plotChart,
      canvasSize: {
        width: (this.$refs.realtimePlotDialog && this.$refs.realtimePlotDialog.$refs && this.$refs.realtimePlotDialog.$refs.plotChart ? this.$refs.realtimePlotDialog.$refs.plotChart : this.$refs.plotChart).offsetWidth,
        height: (this.$refs.realtimePlotDialog && this.$refs.realtimePlotDialog.$refs && this.$refs.realtimePlotDialog.$refs.plotChart ? this.$refs.realtimePlotDialog.$refs.plotChart : this.$refs.plotChart).offsetHeight
      },
      chartData: this.plotChart.data
    });
  
    // Update plot data immediately after chart initialization
    await this.updatePlotData();
  },
  
  getPlotTitle() {
    if (!this.selectedPlotType) return 'Data Plot';
  
    const plotType = this.plotTypes.find(type => type.value === this.selectedPlotType);
    return plotType ? plotType.label : 'Data Plot';
  },
  
  getYAxisLabel() {
    if (!this.selectedPlotType) return 'Value';
  
    switch (this.selectedPlotType) {
      case 'marker_position':
        return 'Position (m)';
      case 'force_magnitude':
      case 'force_components':
        return 'Force (N)';
      case 'marker_distance':
        return 'Distance (m)';
      case 'joint_angles':
        return 'Angle (deg)';
      case 'pelvis_translations':
        return 'Translation (m)';
      default:
        return 'Value';
    }
  },
  
  async updatePlotType() {
    this.selectedVariables = [];
    this.selectedMarkers = [];
    await this.updatePlotData();
  },
  
  async updateSelectedVariables() {
    await this.updatePlotData();
  },
  
  async updateSelectedMarkers() {
    await this.updatePlotData();
  },
  
  generateSampleData() {
    // Generate sample data for testing
    const sampleData = {
      labels: Array.from({length: 100}, (_, i) => i * 0.1),
      datasets: [{
        label: 'Sample Data',
        data: Array.from({length: 100}, (_, i) => Math.sin(i * 0.1) * 10 + Math.random() * 2),
        borderColor: '#FF6384',
        backgroundColor: '#FF638420',
        fill: false,
        tension: 0.1
      }]
    };
  
    return sampleData;
  },
  
  async updatePlotAnimation() {
    await this.updatePlotData();
  },
  
  async updatePlotData() {
    console.log('updatePlotData called', {
      selectedPlotType: this.selectedPlotType,
      selectedVariables: this.selectedVariables,
      selectedMarkers: this.selectedMarkers,
      animations: this.animations.length,
      markersDatasets: Object.keys(this.markersDatasets)
    });
  
    if (!this.selectedPlotType || this.selectedVariables.length === 0) {
      this.plotData = { labels: [], datasets: [] };
      if (this.plotChart) {
        this.plotChart.data = this.plotData;
        this.plotChart.update();
      }
      return;
    }
  
    // For marker-based plots, use marker data time
    let timeData = [];
    if (this.selectedPlotType === 'marker_position' || this.selectedPlotType === 'marker_distance') {
      const markersData = this.markersDatasets[this.selectedPlotAnimation];
      if (markersData && markersData.times) {
        timeData = markersData.times;
      }
    } else {
      // For other plots, use animation data time
      const animation = this.animations[this.selectedPlotAnimation];
      if (animation && animation.data && animation.data.time) {
        timeData = animation.data.time;
      }
    }
  
    if (timeData.length === 0) {
      console.warn('No time data available, using sample data');
      const sampleData = this.generateSampleData();
      this.plotData = sampleData;
  
      if (this.plotChart) {
        this.plotChart.data = this.plotData;
        this.plotChart.update();
      }
      return;
    }
  
    // Initialize plot time range if not set
    if (this.plotTimeRange[1] === 10) {
      this.plotTimeRange = [0, Math.max(...timeData)];
    }
  
    const filteredTimeData = timeData.filter(time =>
      time >= this.plotTimeRange[0] && time <= this.plotTimeRange[1]
    );
  
    this.plotData.labels = filteredTimeData;
    this.plotData.datasets = this.generateDatasets(filteredTimeData);
  
    console.log('Generated plot data:', {
      labels: this.plotData.labels.length,
      datasets: this.plotData.datasets.length,
      firstDataset: this.plotData.datasets[0]
    });
  
    // Ensure chart is initialized before updating
    if (!this.plotChart) {
      console.log('Chart not found, initializing...');
      await this.initializePlotChart();
    }
  
    if (this.plotChart) {
      console.log('Updating chart with data:', {
        labelsLength: this.plotData.labels.length,
        datasetsLength: this.plotData.datasets.length,
        chartExists: !!this.plotChart
      });
  
      this.plotChart.data = this.plotData;
      this.plotChart.update();
  
      console.log('Chart updated successfully');
    } else {
      console.warn('plotChart not found - chart not updated');
    }
  },
  
  generateDatasets(timeData) {
    const datasets = [];
  
    switch (this.selectedPlotType) {
      case 'marker_position':
        datasets.push(...this.generateMarkerPositionDatasets(timeData));
        break;
      case 'force_magnitude':
        datasets.push(...this.generateForceMagnitudeDatasets(timeData));
        break;
      case 'force_components':
        datasets.push(...this.generateForceComponentDatasets(timeData));
        break;
      case 'marker_distance':
        datasets.push(...this.generateMarkerDistanceDatasets(timeData));
        break;
      case 'joint_angles':
        datasets.push(...this.generateJointAngleDatasets(timeData));
        break;
      case 'pelvis_translations':
        datasets.push(...this.generatePelvisTranslationDatasets(timeData));
        break;
    }
  
    return datasets;
  },
  
  generateMarkerPositionDatasets(timeData) {
    const datasets = [];
    const markersData = this.markersDatasets[this.selectedPlotAnimation];
  
    if (!markersData || this.selectedMarkers.length === 0) return datasets;
  
    const colors = ['#FF6384', '#36A2EB', '#FFCE56', '#4BC0C0', '#9966FF', '#FF9F40'];
    let colorIndex = 0;
  
    this.selectedMarkers.forEach(markerName => {
      if (!markersData.data[markerName]) return;
  
      this.selectedVariables.forEach(variable => {
        const data = [];
        const markerData = markersData.data[markerName][variable];
  
        if (markerData && markersData.times) {
          for (let i = 0; i < timeData.length; i++) {
            // Find the closest time index in the marker data
            const targetTime = timeData[i];
            let closestIndex = 0;
            let minDiff = Math.abs(markersData.times[0] - targetTime);
  
            for (let j = 1; j < markersData.times.length; j++) {
              const diff = Math.abs(markersData.times[j] - targetTime);
              if (diff < minDiff) {
                minDiff = diff;
                closestIndex = j;
              }
            }
  
            if (markerData[closestIndex] !== undefined) {
              data.push(markerData[closestIndex]);
            } else {
              data.push(null);
            }
          }
        }
  
        datasets.push({
          label: `${markerName} ${variable.toUpperCase()}`,
          data: data,
          borderColor: colors[colorIndex % colors.length],
          backgroundColor: colors[colorIndex % colors.length] + '20',
          fill: false,
          tension: 0.1
        });
  
        colorIndex++;
      });
    });
  
    return datasets;
  },
  
  generateForceMagnitudeDatasets(timeData) {
    const datasets = [];
    const forcesData = this.forcesDatasets[this.selectedPlotAnimation];
  
    console.log('generateForceMagnitudeDatasets called:', {
      selectedPlotAnimation: this.selectedPlotAnimation,
      forcesData: forcesData ? 'present' : 'missing',
      timeDataLength: timeData.length,
      selectedVariables: this.selectedVariables
    });
  
    if (!forcesData) {
      console.warn('No forces data available for animation', this.selectedPlotAnimation);
      return datasets;
    }
  
    console.log('Forces data details:', {
      timeRange: [Math.min(...forcesData.time), Math.max(...forcesData.time)],
      columns: Object.keys(forcesData.data),
      firstFewTimes: forcesData.time.slice(0, 5)
    });
  
    const colors = ['#FF6384', '#36A2EB', '#FFCE56'];
    let colorIndex = 0;
  
    this.selectedVariables.forEach(variable => {
      const data = [];
  
      for (let i = 0; i < timeData.length; i++) {
        const targetTime = timeData[i];
  
        // Find closest time index using more robust algorithm
        let closestIndex = 0;
        let minDiff = Math.abs(forcesData.time[0] - targetTime);
  
        for (let j = 1; j < forcesData.time.length; j++) {
          const diff = Math.abs(forcesData.time[j] - targetTime);
          if (diff < minDiff) {
            minDiff = diff;
            closestIndex = j;
          }
        }
  
        const timeIndex = closestIndex;
        if (i < 5) { // Log first few time matches
          console.log(`Time matching [${i}]:`, {
            targetTime,
            closestForceTime: forcesData.time[closestIndex],
            minDiff,
            timeIndex: closestIndex
          });
        }
  
        if (minDiff < 0.1) { // Allow up to 0.1 second difference
          let magnitude = 0;
  
          switch (variable) {
            case 'left_magnitude': {
              const leftFx = forcesData.data['L_ground_force_vx']?.[timeIndex] || 0;
              const leftFy = forcesData.data['L_ground_force_vy']?.[timeIndex] || 0;
              const leftFz = forcesData.data['L_ground_force_vz']?.[timeIndex] || 0;
              magnitude = Math.sqrt(leftFx * leftFx + leftFy * leftFy + leftFz * leftFz);
              break;
            }
            case 'right_magnitude': {
              const rightFx = forcesData.data['R_ground_force_vx']?.[timeIndex] || 0;
              const rightFy = forcesData.data['R_ground_force_vy']?.[timeIndex] || 0;
              const rightFz = forcesData.data['R_ground_force_vz']?.[timeIndex] || 0;
              magnitude = Math.sqrt(rightFx * rightFx + rightFy * rightFy + rightFz * rightFz);
              break;
            }
            case 'total_magnitude': {
              const totalFx = (forcesData.data['L_ground_force_vx']?.[timeIndex] || 0) +
                            (forcesData.data['R_ground_force_vx']?.[timeIndex] || 0);
              const totalFy = (forcesData.data['L_ground_force_vy']?.[timeIndex] || 0) +
                            (forcesData.data['R_ground_force_vy']?.[timeIndex] || 0);
              const totalFz = (forcesData.data['L_ground_force_vz']?.[timeIndex] || 0) +
                            (forcesData.data['R_ground_force_vz']?.[timeIndex] || 0);
              magnitude = Math.sqrt(totalFx * totalFx + totalFy * totalFy + totalFz * totalFz);
  
              if (i < 5) { // Log first few values
                console.log(`Total magnitude calculation [${i}]:`, {
                  targetTime,
                  timeIndex,
                  totalFx,
                  totalFy,
                  totalFz,
                  magnitude
                });
              }
              break;
            }
          }
  
          data.push(magnitude);
        } else {
          data.push(null);
        }
      }
  
      const variableLabel = this.availableVariables.find(v => v.value === variable)?.label || variable;
      const dataset = {
        label: variableLabel,
        data: data,
        borderColor: colors[colorIndex % colors.length],
        backgroundColor: colors[colorIndex % colors.length] + '20',
        fill: false,
        tension: 0.1
      };
  
      console.log(`Generated force dataset for ${variable}:`, {
        label: dataset.label,
        dataLength: data.length,
        firstFewValues: data.slice(0, 5),
        nonNullCount: data.filter(d => d !== null).length
      });
  
      datasets.push(dataset);
      colorIndex++;
    });
  
    console.log('Final force datasets:', datasets.length, 'datasets generated');
    return datasets;
  },
  
  generateForceComponentDatasets(timeData) {
    const datasets = [];
    const forcesData = this.forcesDatasets[this.selectedPlotAnimation];
  
    if (!forcesData) return datasets;
  
    const colors = ['#FF6384', '#36A2EB', '#FFCE56', '#4BC0C0', '#9966FF', '#FF9F40'];
    let colorIndex = 0;
  
    this.selectedVariables.forEach(variable => {
      const data = [];
      const columnMap = {
        'left_fx': 'L_ground_force_vx',
        'left_fy': 'L_ground_force_vy',
        'left_fz': 'L_ground_force_vz',
        'right_fx': 'R_ground_force_vx',
        'right_fy': 'R_ground_force_vy',
        'right_fz': 'R_ground_force_vz'
      };
  
      const columnName = columnMap[variable];
      if (!columnName || !forcesData.data[columnName]) return;
  
      for (let i = 0; i < timeData.length; i++) {
        const timeIndex = forcesData.time.findIndex(t => Math.abs(t - timeData[i]) < 0.001);
        if (timeIndex !== -1) {
          data.push(forcesData.data[columnName][timeIndex] || 0);
        } else {
          data.push(null);
        }
      }
  
      const variableLabel = this.availableVariables.find(v => v.value === variable)?.label || variable;
      datasets.push({
        label: variableLabel,
        data: data,
        borderColor: colors[colorIndex % colors.length],
        backgroundColor: colors[colorIndex % colors.length] + '20',
        fill: false,
        tension: 0.1
      });
  
      colorIndex++;
    });
  
    return datasets;
  },
  
  generateMarkerDistanceDatasets(timeData) {
    const datasets = [];
    const markersData = this.markersDatasets[this.selectedPlotAnimation];
  
    if (!markersData || this.selectedMarkers.length < 2) return datasets;
  
    const data = [];
    const marker1 = this.selectedMarkers[0];
    const marker2 = this.selectedMarkers[1];
  
    if (!markersData.data[marker1] || !markersData.data[marker2]) return datasets;
  
    for (let i = 0; i < timeData.length; i++) {
      const targetTime = timeData[i];
      let closestIndex = 0;
      let minDiff = Math.abs(markersData.times[0] - targetTime);
  
      for (let j = 1; j < markersData.times.length; j++) {
        const diff = Math.abs(markersData.times[j] - targetTime);
        if (diff < minDiff) {
          minDiff = diff;
          closestIndex = j;
        }
      }
  
      const x1 = markersData.data[marker1].x[closestIndex];
      const y1 = markersData.data[marker1].y[closestIndex];
      const z1 = markersData.data[marker1].z[closestIndex];
      const x2 = markersData.data[marker2].x[closestIndex];
      const y2 = markersData.data[marker2].y[closestIndex];
      const z2 = markersData.data[marker2].z[closestIndex];
  
      if (x1 !== undefined && y1 !== undefined && z1 !== undefined &&
          x2 !== undefined && y2 !== undefined && z2 !== undefined) {
        const distance = Math.sqrt(
          Math.pow(x2 - x1, 2) +
          Math.pow(y2 - y1, 2) +
          Math.pow(z2 - z1, 2)
        );
        data.push(distance);
      } else {
        data.push(null);
      }
    }
  
    datasets.push({
      label: `Distance: ${marker1} - ${marker2}`,
      data: data,
      borderColor: '#FF6384',
      backgroundColor: '#FF638420',
      fill: false,
      tension: 0.1
    });
  
    return datasets;
  },
  
  generateJointAngleDatasets(timeData) {
    const datasets = [];
    const animation = this.animations[this.selectedPlotAnimation];
  
    if (!animation || !animation.data) return datasets;
  
    const colors = ['#FF6384', '#36A2EB', '#FFCE56', '#4BC0C0', '#9966FF', '#FF9F40'];
    let colorIndex = 0;
  
    this.selectedVariables.forEach(variable => {
      if (!animation.data[variable]) return;
  
      const data = [];
      for (let i = 0; i < timeData.length; i++) {
        const timeIndex = animation.data.time.findIndex(t => Math.abs(t - timeData[i]) < 0.001);
        if (timeIndex !== -1) {
          // Convert radians to degrees for display
          const angleRad = animation.data[variable][timeIndex];
          const angleDeg = angleRad * (180 / Math.PI);
          data.push(angleDeg);
        } else {
          data.push(null);
        }
      }
  
      const variableLabel = this.availableVariables.find(v => v.value === variable)?.label || variable;
      datasets.push({
        label: variableLabel,
        data: data,
        borderColor: colors[colorIndex % colors.length],
        backgroundColor: colors[colorIndex % colors.length] + '20',
        fill: false,
        tension: 0.1
      });
  
      colorIndex++;
    });
  
    return datasets;
  },
  
  generatePelvisTranslationDatasets(timeData) {
    const datasets = [];
    const animation = this.animations[this.selectedPlotAnimation];
  
    if (!animation || !animation.data) return datasets;
  
    const colors = ['#FF6384', '#36A2EB', '#FFCE56'];
    let colorIndex = 0;
  
    this.selectedVariables.forEach(variable => {
      if (!animation.data[variable]) return;
  
      const data = [];
      for (let i = 0; i < timeData.length; i++) {
        const timeIndex = animation.data.time.findIndex(t => Math.abs(t - timeData[i]) < 0.001);
        if (timeIndex !== -1) {
          data.push(animation.data[variable][timeIndex]);
        } else {
          data.push(null);
        }
      }
  
      const variableLabel = this.availableVariables.find(v => v.value === variable)?.label || variable;
      datasets.push({
        label: variableLabel,
        data: data,
        borderColor: colors[colorIndex % colors.length],
        backgroundColor: colors[colorIndex % colors.length] + '20',
        fill: false,
        tension: 0.1
      });
  
      colorIndex++;
    });
  
    return datasets;
  },
  
  getAvailableJointAngles() {
    const animation = this.animations[this.selectedPlotAnimation];
    if (!animation || !animation.data) return [];
  
    const angleColumns = Object.keys(animation.data).filter(key =>
      key.includes('_r') || key.includes('_l') || key.includes('_angle')
    );
  
    return angleColumns.map(column => ({
      label: column.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase()),
      value: column
    }));
  },
  
  updatePlotInRealTime() {
    if (!this.plotUpdatesEnabled || !this.plotChart || !this.plotSettings.showCurrentTime) {
      return;
    }
  
    const currentTime = this.time;
  
    // Update vertical line annotation for current time
    if (this.plotChart.options.plugins.annotation) {
      this.plotChart.options.plugins.annotation.annotations.currentTime.value = currentTime;
    } else {
      this.plotChart.options.plugins.annotation = {
        annotations: {
          currentTime: {
            type: 'line',
            xMin: currentTime,
            xMax: currentTime,
            borderColor: '#FF0000',
            borderWidth: 2,
            label: {
              content: 'Current Time',
              enabled: true,
              position: 'top'
            }
          }
        }
      };
    }
  
    this.plotChart.update('none');
  },
  
  togglePlotUpdates() {
    this.plotUpdatesEnabled = !this.plotUpdatesEnabled;
  },
  
  exportPlot() {
    if (!this.plotChart) return;
  
    const link = document.createElement('a');
    link.download = `plot_${new Date().toISOString().slice(0, 19).replace(/:/g, '-')}.png`;
    link.href = this.plotChart.toBase64Image();
    link.click();
  },
  
  // Dialog drag and resize methods
  startDragPlotDialog(event) {
    event.preventDefault();
    this.isDraggingPlotDialog = true;
  
    const clientX = event.clientX || event.touches[0].clientX;
    const clientY = event.clientY || event.touches[0].clientY;
  
    this.plotDragOffset = {
      x: clientX - this.plottingDialogPosition.x,
      y: clientY - this.plottingDialogPosition.y
    };
  
    document.addEventListener('mousemove', this.onDragPlotDialog);
    document.addEventListener('mouseup', this.stopDragPlotDialog);
    document.addEventListener('touchmove', this.onDragPlotDialog);
    document.addEventListener('touchend', this.stopDragPlotDialog);
  },
  
  onDragPlotDialog(event) {
    if (!this.isDraggingPlotDialog) return;
  
    const clientX = event.clientX || event.touches[0].clientX;
    const clientY = event.clientY || event.touches[0].clientY;
  
    this.plottingDialogPosition = {
      x: Math.max(0, Math.min(window.innerWidth - 300, clientX - this.plotDragOffset.x)),
      y: Math.max(0, Math.min(window.innerHeight - 100, clientY - this.plotDragOffset.y))
    };
  },
  
  stopDragPlotDialog() {
    this.isDraggingPlotDialog = false;
    document.removeEventListener('mousemove', this.onDragPlotDialog);
    document.removeEventListener('mouseup', this.stopDragPlotDialog);
    document.removeEventListener('touchmove', this.onDragPlotDialog);
    document.removeEventListener('touchend', this.stopDragPlotDialog);
  },
  
  startResizePlotDialog(event) {
    event.preventDefault();
    event.stopPropagation();
  
    this.isResizingPlotDialog = true;
  
    const clientX = event.clientX || event.touches[0].clientX;
    const clientY = event.clientY || event.touches[0].clientY;
  
    this.plotResizeStartPosition = { x: clientX, y: clientY };
    this.plotResizeStartSize = { ...this.plottingDialogSize };
  
    document.addEventListener('mousemove', this.onResizePlotDialog);
    document.addEventListener('mouseup', this.stopResizePlotDialog);
    document.addEventListener('touchmove', this.onResizePlotDialog);
    document.addEventListener('touchend', this.stopResizePlotDialog);
  },
  
  onResizePlotDialog(event) {
    if (!this.isResizingPlotDialog) return;
  
    const clientX = event.clientX || event.touches[0].clientX;
    const clientY = event.clientY || event.touches[0].clientY;
  
    const deltaX = clientX - this.plotResizeStartPosition.x;
    const deltaY = clientY - this.plotResizeStartPosition.y;
  
    this.plottingDialogSize = {
      width: Math.max(600, this.plotResizeStartSize.width + deltaX),
      height: Math.max(400, this.plotResizeStartSize.height + deltaY)
    };
  
    // Update chart size
    this.$nextTick(() => {
      if (this.plotChart) {
        this.plotChart.resize();
      }
    });
  },
  
  stopResizePlotDialog() {
    this.isResizingPlotDialog = false;
    document.removeEventListener('mousemove', this.onResizePlotDialog);
    document.removeEventListener('mouseup', this.stopResizePlotDialog);
    document.removeEventListener('touchmove', this.onResizePlotDialog);
    document.removeEventListener('touchend', this.stopResizePlotDialog);
  }
  },
}
