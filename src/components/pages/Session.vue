<template>
    <div class="viewer-container d-flex">
      <!-- Top-level video container - hide when video plane is visible (but keep in DOM with v-show so video element remains accessible) -->
      <div id="video-overlay" v-if="videoFile" v-show="!videoPlaneSettings.visible" :style="{
        position: 'fixed',
        top: videoPosition.y + 'px',
        left: videoPosition.x + 'px',
        width: videoSize.width + 'px',
        background: '#000',
        border: '2px solid #fff',
        borderRadius: '8px',
        zIndex: 99999,
        boxShadow: '0 4px 20px rgba(0,0,0,0.8)',
        overflow: 'hidden',
        cursor: isDragging ? 'grabbing' : 'default'
      }">
        <div
          :style="{
            display: 'flex',
            justifyContent: 'space-between',
            padding: '4px',
            background: 'rgba(0, 0, 0, 0.8)',
            cursor: 'grab'
          }"
          @mousedown="startDrag"
          @touchstart="startDrag"
        >
          <div style="display: flex; align-items: center;">
            <v-icon x-small dark class="mr-1">mdi-drag</v-icon>
            <span class="caption white--text">Drag to move</span>
          </div>
          <div style="display: flex; align-items: center;">
            <v-btn icon x-small dark class="mr-1" @click.stop="toggleVideoOverlay">
              <v-icon :color="videoOverlayMode ? 'cyan lighten-2' : 'grey lighten-1'">
                {{ videoOverlayMode ? 'mdi-vector-polyline' : 'mdi-vector-polyline-remove' }}
              </v-icon>
            </v-btn>
            <v-btn icon x-small dark @click="toggleVideoPreview" class="mr-1">
              <v-icon>{{ videoMinimized ? 'mdi-arrow-expand' : 'mdi-arrow-collapse' }}</v-icon>
            </v-btn>
            <v-btn icon x-small dark @click="closeVideo">
              <v-icon>mdi-close</v-icon>
            </v-btn>
          </div>
        </div>
        <div :style="{ position: 'relative' }">
          <video
            ref="videoPreview"
            :style="{ width: '100%', height: 'auto', minHeight: videoMinimized ? '120px' : '200px' }"
            @loadedmetadata="handleVideoMetadata"
            @timeupdate="handleVideoTimeUpdate"
            :loop="isLooping"
            controls
          >
            <source :src="videoUrl" :type="videoFile.type">
            Your browser does not support the video tag.
          </video>
          <canvas
            v-show="videoOverlayMode"
            ref="videoProjectionCanvas"
            :style="{
              position: 'absolute',
              top: '0',
              left: '0',
              width: '100%',
              height: '100%',
              pointerEvents: 'none',
              opacity: videoOverlayOpacity
            }"
          ></canvas>
        </div>

        <!-- Resize handle -->
        <div
          :style="{
            position: 'absolute',
            bottom: '0',
            right: '0',
            width: '20px',
            height: '20px',
            cursor: 'nwse-resize',
            background: 'linear-gradient(135deg, transparent 50%, rgba(255,255,255,0.5) 50%)'
          }"
          @mousedown="startResize"
          @touchstart="startResize"
        ></div>
      </div>

      <!-- Live iPhone RGB preview from the FastSAM WebSocket (same chrome as recording video) -->
      <div
        id="live-camera-preview-overlay"
        v-if="liveCameraPreviewVisible"
        :style="{
          position: 'fixed',
          top: liveCameraPreviewPosition.y + 'px',
          left: liveCameraPreviewPosition.x + 'px',
          width: liveCameraPreviewSize.width + 'px',
          background: '#000',
          border: '2px solid #4dd0e1',
          borderRadius: '8px',
          zIndex: 99998,
          boxShadow: '0 4px 20px rgba(0,0,0,0.8)',
          overflow: 'hidden',
          cursor: liveCameraPreviewDragging ? 'grabbing' : 'default'
        }"
      >
        <div
          :style="{
            display: 'flex',
            justifyContent: 'space-between',
            padding: '4px',
            background: 'rgba(0, 0, 0, 0.85)',
            cursor: 'grab'
          }"
          @mousedown="startLiveCameraPreviewDrag"
          @touchstart="startLiveCameraPreviewDrag"
        >
          <div style="display: flex; align-items: center;">
            <v-icon x-small dark class="mr-1">mdi-cellphone</v-icon>
            <span class="caption white--text">Live camera</span>
          </div>
          <div style="display: flex; align-items: center;">
            <v-btn icon x-small dark class="mr-1" @click.stop="toggleLiveCameraPreviewMinimized">
              <v-icon>{{ liveCameraPreviewMinimized ? 'mdi-arrow-expand' : 'mdi-arrow-collapse' }}</v-icon>
            </v-btn>
            <v-btn icon x-small dark @click.stop="closeLiveCameraPreview">
              <v-icon>mdi-close</v-icon>
            </v-btn>
          </div>
        </div>
        <img
          v-if="liveCameraPreviewUrl"
          :src="liveCameraPreviewUrl"
          alt="Live iPhone camera"
          :style="{
            width: '100%',
            height: 'auto',
            display: 'block',
            minHeight: liveCameraPreviewMinimized ? '100px' : '160px',
            background: '#111'
          }"
        />
        <div
          v-else
          class="caption grey--text text-center pa-4"
        >
          Waiting for live frames…
        </div>
        <div
          :style="{
            position: 'absolute',
            bottom: '0',
            right: '0',
            width: '20px',
            height: '20px',
            cursor: 'nwse-resize',
            background: 'linear-gradient(135deg, transparent 50%, rgba(77,208,225,0.6) 50%)'
          }"
          @mousedown="startLiveCameraPreviewResize"
          @touchstart="startLiveCameraPreviewResize"
        ></div>
      </div>
  
      <!-- Left Sidebar -->
      <div class="left d-flex flex-column" :class="{ 'hidden': !showLeftSidebar }" v-if="$route.query.embed !== 'true'">
        <!-- Empty left sidebar - will be populated later -->
        <div class="left-content flex-grow-1">
          <div class="pa-4">
            <h2 class="text-h6 white--text mb-4">Files</h2>
  
            <!-- Conversion Status Indicator -->
            <div v-if="converting" class="conversion-status mb-4">
              <v-card class="pa-3" color="rgba(79, 70, 229, 0.2)" outlined>
                <div class="d-flex align-center">
                  <v-progress-circular
                    indeterminate
                    color="indigo"
                    size="20"
                    width="2"
                    class="mr-3"
                  />
                  <div>
                    <div class="text-subtitle-2 white--text">Converting OpenSim Files</div>
                    <div class="text-caption grey--text">Processing .osim and .mot files...</div>
                  </div>
                </div>
              </v-card>
            </div>
  
            <!-- Shared Session Loading Status Indicator -->
            <div v-if="loadingSharedSession" class="conversion-status mb-4">
              <v-card class="pa-3" color="rgba(79, 70, 229, 0.2)" outlined>
                <div class="d-flex align-center">
                  <v-progress-circular
                    indeterminate
                    color="indigo"
                    size="20"
                    width="2"
                    class="mr-3"
                  />
                  <div>
                    <div class="text-subtitle-2 white--text">Loading Shared Visualization</div>
                    <div class="text-caption grey--text">Loading visualization data...</div>
                  </div>
                </div>
              </v-card>
            </div>
  
            <!-- Add Import Button Here -->
            <v-btn color="#4B5563" class="mb-4 white--text custom-btn" block @click="openImportDialog" :disabled="converting">
              <v-icon left>mdi-import</v-icon>
              Import
            </v-btn>

            <!-- Clear Scene Button -->
            <v-btn color="#4B5563" class="mb-4 white--text custom-btn" block @click="clearScene" :disabled="animations.length === 0 && smplSequences.length === 0 && customObjects.length === 0 && Object.keys(markersDatasets).length === 0">
              <v-icon left>mdi-delete-sweep</v-icon>
              Clear Scene
            </v-btn>

            <v-card v-if="videoFile" class="mb-4 video-info-card" dark outlined>
              <v-card-title class="py-2 px-3 d-flex align-center" style="cursor: pointer;" @click="showVideoDetails = !showVideoDetails">
                <v-icon small left class="mr-2">mdi-video</v-icon>
                <span class="subtitle-2 text-truncate">{{ videoFile.name }}</span>
                <v-spacer></v-spacer>
                <v-btn icon small color="error" @click.stop="closeVideo" class="mr-1">
                  <v-icon small>mdi-delete</v-icon>
                </v-btn>
                <v-icon small>{{ showVideoDetails ? 'mdi-chevron-up' : 'mdi-chevron-down' }}</v-icon>
              </v-card-title>
              <v-expand-transition>
                <v-card-text v-show="showVideoDetails" class="py-2 px-3">
                <div class="text-caption grey--text mb-1">
                  Duration: {{ formattedVideoDuration }}
                </div>
                <div class="text-caption grey--text mb-1">
                  Video FPS: {{ videoFrameRate }}
                </div>
                <div class="text-caption grey--text mb-2">
                  Sequence FPS: {{ frameRateDisplay }}
                </div>
                <v-divider class="my-3" dark></v-divider>
                <div class="text-caption grey--text mb-2">
                  Scene Placement
                </div>
                <v-switch
                  dense
                  hide-details
                  color="cyan lighten-2"
                  class="mt-0"
                  v-model="videoPlaneSettings.visible"
                  label="Show video plane"
                ></v-switch>
                <div v-show="videoPlaneSettings.visible">
                  <v-switch
                    dense
                    hide-details
                    color="cyan lighten-2"
                    class="mt-1"
                    v-model="videoPlaneSettings.followCamera"
                    label="Follow camera"
                  ></v-switch>
                  <div class="text-caption grey--text mt-2 mb-1">
                    Plane Distance (m): {{ videoPlaneSettings.distance.toFixed(2) }}
                  </div>
                  <v-slider
                    dense
                    hide-details
                    v-model="videoPlaneSettings.distance"
                    :min="0.5"
                    :max="50"
                    :step="0.1"
                    color="cyan lighten-2"
                  ></v-slider>
                  <div class="text-caption grey--text mt-2 mb-1">
                    Plane Width (m): {{ videoPlaneSettings.width.toFixed(2) }}
                  </div>
                  <v-slider
                    dense
                    hide-details
                    v-model="videoPlaneSettings.width"
                    :min="1"
                    :max="100"
                    :step="0.1"
                    color="cyan lighten-2"
                  ></v-slider>
                  <div class="text-caption grey--text mt-2 mb-1">
                    Plane Opacity: {{ Math.round(videoPlaneSettings.opacity * 100) }}%
                  </div>
                  <v-slider
                    dense
                    hide-details
                    :value="Math.round(videoPlaneSettings.opacity * 100)"
                    @input="onVideoPlaneOpacityInput"
                    :min="10"
                    :max="100"
                    :step="5"
                    color="cyan lighten-2"
                  ></v-slider>
                </div>
                </v-card-text>
              </v-expand-transition>
            </v-card>

            <!-- Live IK Stream controls -->
            <v-card class="mb-4" dark outlined>
              <v-card-title class="py-2 px-3 d-flex align-center" style="cursor: pointer;" @click="showLiveStreamDetails = !showLiveStreamDetails">
                <v-icon small left class="mr-2">mdi-wifi</v-icon>
                <span class="subtitle-2">Live IK Stream</span>
                <v-spacer></v-spacer>
                <v-btn icon x-small @click.stop="openLiveStreamInfoDialog" class="mr-1">
                  <v-icon small>mdi-information-outline</v-icon>
                </v-btn>
                <v-icon small>{{ showLiveStreamDetails ? 'mdi-chevron-up' : 'mdi-chevron-down' }}</v-icon>
              </v-card-title>
              <v-expand-transition>
                <v-card-text v-show="showLiveStreamDetails" class="py-2 px-3">
                  <v-text-field
                    v-model="liveUrl"
                    dense
                    hide-details
                    label="WebSocket URL"
                  ></v-text-field>
                  <div class="d-flex align-center mt-2">
                    <v-btn
                      small
                      color="indigo"
                      class="mr-2"
                      :disabled="liveStatus === 'connecting'"
                      @click="connectLiveStream"
                      v-if="liveStatus !== 'connected'"
                    >
                      <v-icon left small>mdi-play-circle</v-icon>
                      Connect
                    </v-btn>
                    <v-btn
                      small
                      color="red darken-1"
                      class="mr-2"
                      v-else
                      @click="disconnectLiveStream(true)"
                    >
                      <v-icon left small>mdi-stop-circle</v-icon>
                      Disconnect
                    </v-btn>
                    <span class="text-caption grey--text">
                      Status: {{ liveStatus }}
                    </span>
                  </div>
                  <div class="d-flex align-center mt-1">
                    <v-switch
                      v-model="liveAutoConnect"
                      dense
                      hide-details
                      class="mt-0 pt-0 mr-2"
                      style="flex-shrink: 0;"
                      @change="onLiveAutoConnectToggle"
                    ></v-switch>
                    <span class="text-caption grey--text">
                      Auto-connect{{ liveAutoConnect && liveStatus !== 'connected' ? ' (probing…)' : '' }}
                    </span>
                  </div>
                  <div class="text-caption grey--text mt-2">
                    Stream Hz: {{ liveStreamHzDisplay }}
                  </div>
                  <div class="text-caption grey--text mt-1" v-if="liveCaptureToScreenLowerBoundMs !== null">
                    Camera capture→screen: ≥{{ Math.round(liveCaptureToScreenLowerBoundMs) }} ms
                  </div>
                  <div class="text-caption grey--text mt-1" v-if="livePhoneCaptureDeliveryMs !== null">
                    iPhone capture delivery: {{ Math.round(livePhoneCaptureDeliveryMs) }} ms
                  </div>
                  <div class="text-caption grey--text mt-1" v-if="livePhoneServerHoldMs !== null">
                    iPhone server hold: {{ livePhoneServerHoldMs.toFixed(1) }} ms
                  </div>
                  <div class="text-caption grey--text mt-1" v-if="liveHostFrameLatencyMs !== null">
                    Host receipt→screen: {{ Math.round(liveHostFrameLatencyMs) }} ms
                  </div>
                  <div class="text-caption grey--text mt-1" v-if="liveHostProcessingLatencyMs !== null">
                    PC pipeline: {{ Math.round(liveHostProcessingLatencyMs) }} ms
                  </div>
                  <div class="text-caption grey--text mt-1" v-if="liveTransportLatencyMs !== null">
                    Server send→screen: {{ Math.round(liveTransportLatencyMs) }} ms
                  </div>
                  <div class="text-caption grey--text mt-1" v-if="liveBrowserQueueLatencyMs !== null">
                    Browser receive→screen: {{ Math.round(liveBrowserQueueLatencyMs) }} ms
                  </div>
                  <div class="text-caption grey--text text--darken-1 mt-1" v-if="liveHostFrameLatencyMs !== null">
                    Camera total is a lower bound; excludes USB transit and monitor pixel response.
                  </div>
                  <div class="d-flex align-center mt-1">
                    <v-switch
                      v-model="liveVisualInterpolation"
                      dense
                      hide-details
                      class="mt-0 pt-0 mr-2"
                      style="flex-shrink: 0;"
                    ></v-switch>
                    <span class="text-caption grey--text">
                      Low-latency motion smoothing
                    </span>
                  </div>

                  <div v-if="liveMode || liveStatus === 'connected'" class="mt-3">
                    <v-divider class="mb-3" dark></v-divider>
                    <v-switch
                      :input-value="liveTarget.enabled"
                      dense
                      hide-details
                      color="cyan lighten-2"
                      class="mt-0"
                      label="Target"
                      @change="onLiveTargetEnabledChange"
                    ></v-switch>
                    <div v-show="liveTarget.enabled">
                      <v-select
                        v-model="liveTarget.objectType"
                        :items="liveTargetObjectTypes"
                        dense
                        hide-details
                        label="Object type"
                        class="mt-2"
                        @change="onLiveTargetObjectTypeChange"
                      ></v-select>
                      <div class="text-caption grey--text mt-3 mb-1">
                        Size (m): {{ Number(liveTarget.size).toFixed(2) }}
                      </div>
                      <v-slider
                        :value="liveTarget.size"
                        dense
                        hide-details
                        :min="0.03"
                        :max="1.0"
                        :step="0.01"
                        color="cyan lighten-2"
                        @input="onLiveTargetSizeInput"
                      ></v-slider>
                      <div class="text-caption grey--text mt-3 mb-1">
                        Position from scene origin (m)
                      </div>
                      <div class="d-flex">
                        <v-text-field
                          :value="liveTarget.position.x"
                          dense
                          hide-details
                          type="number"
                          step="0.01"
                          label="X"
                          class="mr-1"
                          @input="(value) => onLiveTargetPositionInput('x', value)"
                        ></v-text-field>
                        <v-text-field
                          :value="liveTarget.position.y"
                          dense
                          hide-details
                          type="number"
                          step="0.01"
                          label="Y"
                          class="mx-1"
                          @input="(value) => onLiveTargetPositionInput('y', value)"
                        ></v-text-field>
                        <v-text-field
                          :value="liveTarget.position.z"
                          dense
                          hide-details
                          type="number"
                          step="0.01"
                          label="Z"
                          class="ml-1"
                          @input="(value) => onLiveTargetPositionInput('z', value)"
                        ></v-text-field>
                      </div>
                      <div class="text-caption grey--text mt-3 mb-1">
                        Rotation (deg)
                      </div>
                      <div class="d-flex">
                        <v-text-field
                          :value="liveTarget.rotation.x"
                          dense
                          hide-details
                          type="number"
                          step="1"
                          label="X"
                          class="mr-1"
                          @input="(value) => onLiveTargetRotationInput('x', value)"
                        ></v-text-field>
                        <v-text-field
                          :value="liveTarget.rotation.y"
                          dense
                          hide-details
                          type="number"
                          step="1"
                          label="Y"
                          class="mx-1"
                          @input="(value) => onLiveTargetRotationInput('y', value)"
                        ></v-text-field>
                        <v-text-field
                          :value="liveTarget.rotation.z"
                          dense
                          hide-details
                          type="number"
                          step="1"
                          label="Z"
                          class="ml-1"
                          @input="(value) => onLiveTargetRotationInput('z', value)"
                        ></v-text-field>
                      </div>
                    </div>
                  </div>

                  <div v-if="liveMode || liveStatus === 'connected'" class="mt-3">
                    <v-divider class="mb-3" dark></v-divider>
                    <v-switch :input-value="liveCaptureCamera.enabled" dense hide-details
                      label="Capture camera (iPhone)" color="cyan lighten-2"
                      @change="onLiveCaptureCameraEnabledChange"></v-switch>
                    <div v-show="liveCaptureCamera.enabled">
                      <div v-for="field in ['position', 'rotation']" :key="field" class="mt-3">
                        <div class="text-caption grey--text mb-1">
                          {{ field === 'position' ? 'World position (m)' : 'Rotation XYZ (deg)' }}
                        </div>
                        <div class="d-flex">
                          <v-text-field v-for="axis in ['x', 'y', 'z']" :key="axis"
                            :value="formatLiveCaptureCameraValue(field, liveCaptureCamera[field][axis])"
                            :label="axis.toUpperCase()"
                            type="number" :step="field === 'position' ? 0.01 : 1"
                            dense hide-details class="mr-1"
                            @input="value => onLiveCaptureCameraInput(field, axis, value)"></v-text-field>
                        </div>
                      </div>
                      <div class="text-caption grey--text mt-2">Rear lens faces local +Z; phone top is +Y. Sized like iPhone 12 (71.5×146.7×7.4 mm). Live stream poses auto-enable this mesh.</div>
                    </div>
                  </div>

                  <!-- Multi-camera split view picker, also exposed here so it's
                       reachable while configuring or watching a live stream. -->
                  <div class="d-flex align-center mt-3">
                    <div class="text-caption grey--text mr-2" style="flex-shrink: 0;">Views:</div>
                    <v-btn-toggle :value="splitViewCount - 1" mandatory dense dark group color="indigo" @change="(v) => setSplitViewCount(v + 1)">
                      <v-btn x-small title="Single view">
                        <v-icon x-small>mdi-square-outline</v-icon>
                      </v-btn>
                      <v-btn x-small title="Two views (side by side)">
                        <v-icon x-small>mdi-view-split-vertical</v-icon>
                      </v-btn>
                      <v-btn x-small title="Three views (columns)">
                        <v-icon x-small>mdi-view-column</v-icon>
                      </v-btn>
                      <v-btn x-small title="Four views (2x2 grid)">
                        <v-icon x-small>mdi-view-grid</v-icon>
                      </v-btn>
                    </v-btn-toggle>
                  </div>

                </v-card-text>
              </v-expand-transition>
            </v-card>

            <v-card class="mb-4" dark outlined>
              <v-card-title class="py-2 px-3 d-flex align-center" style="cursor: pointer;" @click="showSyncDetails = !showSyncDetails">
                <v-icon small left class="mr-2">mdi-timeline-clock</v-icon>
                <span class="subtitle-2">Sync</span>
                <v-spacer></v-spacer>
                <v-icon small>{{ showSyncDetails ? 'mdi-chevron-up' : 'mdi-chevron-down' }}</v-icon>
              </v-card-title>
              <v-expand-transition>
                <v-card-text v-show="showSyncDetails" class="py-2 px-3">
                  <v-select
                    dense
                    hide-details
                    outlined
                    v-model="syncMode"
                    :items="syncModeOptions"
                    label="Sync mode"
                  ></v-select>
                  <div v-if="syncMode === 'time'" class="mt-2">
                    <v-alert text dense color="indigo darken-2">
                      <span class="text-caption">Align all datasets so their time starts at zero.</span>
                    </v-alert>
                  </div>
                  <div v-if="syncMode === 'frame'" class="mt-3">
                    <div class="text-caption grey--text mb-1">
                      Reference Frame: {{ syncReferenceFrame }}
                    </div>
                    <v-slider
                      dense
                      hide-details
                      v-model="syncReferenceFrame"
                      :min="0"
                      :max="maxFrameIndex"
                      :step="1"
                      :disabled="maxFrameIndex === 0"
                      color="indigo lighten-2"
                    ></v-slider>
                    <v-alert text dense color="indigo darken-2" class="mt-2">
                      <span class="text-caption">Shift all datasets so this frame becomes time zero.</span>
                    </v-alert>
                  </div>
                </v-card-text>
              </v-expand-transition>
            </v-card>

  
  
            <!-- Getting Started Section (shown when no files are loaded) -->
            <div v-if="animations.length === 0 && smplSequences.length === 0 && !converting && Object.keys(markersDatasets).length === 0" class="getting-started-section mb-4">
              <v-card dark class="pa-4" style="background: rgba(0, 0, 0, 0.3); border: 1px solid rgba(255, 255, 255, 0.1);">
                <div class="d-flex align-center mb-3">
                  <v-icon color="primary" class="mr-2">mdi-information-outline</v-icon>
                  <h3 class="text-subtitle-1">Getting Started</h3>
                </div>
  
                <div class="text-caption mb-3">
                  <strong>Import Methods:</strong>
                </div>
  
                <div class="mb-3">
                  <v-btn
                    color="primary"
                    small
                    outlined
                    block
                    @click="showSampleSelectionDialog = true"
                    class="mb-2"
                  >
                    <v-icon left small>mdi-play-circle</v-icon>
                    Try Sample Data
                  </v-btn>
                  <div class="text-caption grey--text mb-3">
                    Explore with pre-loaded motion capture data
                  </div>
  
                </div>
  
                <v-divider class="my-3" style="opacity: 0.3;"></v-divider>
  
                <div class="text-caption mb-2">
                  <strong>Workflow Options:</strong>
                </div>
  
                <div class="workflow-steps text-caption">
                  <div class="step-item mb-2">
                    <div class="d-flex align-center">
                      <v-icon x-small color="orange" class="mr-2">mdi-numeric-1-circle</v-icon>
                      <span class="font-weight-medium">OpenSim Files</span>
                    </div>
                    <div class="ml-5 grey--text">
                      Upload .osim model + .mot motion files
                    </div>
                  </div>
  
                  <div class="step-item mb-2">
                    <div class="d-flex align-center">
                      <v-icon x-small color="indigo" class="mr-2">mdi-numeric-2-circle</v-icon>
                      <span class="font-weight-medium">Motion Data</span>
                    </div>
                    <div class="ml-5 grey--text">
                      Load .json files or .trc marker files
                    </div>
                  </div>
  
                  <div class="step-item mb-2">
                    <div class="d-flex align-center">
                      <v-icon x-small color="green" class="mr-2">mdi-numeric-3-circle</v-icon>
                      <span class="font-weight-medium">Enhance</span>
                    </div>
                    <div class="ml-5 grey--text">
                      Add forces (.mot), video, or 3D models
                    </div>
                  </div>
                </div>
  
                <v-divider class="my-3" style="opacity: 0.3;"></v-divider>
  
                <div class="text-caption mb-2">
                  <strong>Tips:</strong>
                </div>
                <ul class="text-caption grey--text pl-4 mb-0">
                  <li class="mb-1">Drag & drop files directly into the viewer (.json, .trc, .osim, .mot)</li>
                  <li class="mb-1">Use Import button for batch uploads</li>
                  <li class="mb-1">Multiple subjects can be loaded together</li>
                  <li class="mb-1">.trc files can be loaded independently</li>
                  <li class="mb-1">.mot force files are automatically detected and positioned at feet</li>
                </ul>
              </v-card>
            </div>
  
            <!-- Legend -->
            <div class="legend flex-grow-1 mb-4">
              <!-- Add animation control buttons -->
              <div class="d-flex align-center mb-4" v-if="animations.length > 0 || smplSequences.length > 0" style="cursor: pointer;" @click="showAnimationsDetails = !showAnimationsDetails">
                <div class="text-subtitle-2 mr-2">Animations</div>
                <v-spacer></v-spacer>
                <v-icon small>{{ showAnimationsDetails ? 'mdi-chevron-up' : 'mdi-chevron-down' }}</v-icon>
              </div>
              <div class="d-flex align-center mb-4" v-if="animations.length > 0 || smplSequences.length > 0" style="cursor: pointer;" @click="showAnimationsDetails = !showAnimationsDetails">
                <v-spacer></v-spacer>
                <v-btn x-small text color="primary" @click.stop="setAllAnimationsPlayable(true)" class="mr-1">
                  <v-icon x-small left>mdi-play-circle</v-icon>
                  All
                </v-btn>
                <v-btn x-small text color="grey" @click.stop="setAllAnimationsPlayable(false)">
                  <v-icon x-small left>mdi-pause-circle</v-icon>
                  None
                </v-btn>
              </div>
              <v-expand-transition>
                <div v-show="showAnimationsDetails">
  
              <!-- Animation Files List -->
              <div v-for="(animation, index) in animations" :key="`animation-${index}`" class="legend-item mb-4">
                <div class="d-flex mb-2">
                  <div class="color-box" :style="{ backgroundColor: formatColor(colors[index]) }"></div>
                  <div class="ml-2" style="flex-grow: 1; min-width: 0;">
                    <div class="d-flex align-center">
                      <v-text-field v-model="animation.trialName" dense hide-details class="trial-name-input" style="flex: 1;" />
                      <v-icon small class="ml-2" style="cursor: pointer;" @click="toggleAnimationDetails(index)">{{ getAnimationDetailsExpanded(index) ? 'mdi-chevron-up' : 'mdi-chevron-down' }}</v-icon>
                    </div>
                    <v-expand-transition>
                      <div v-show="getAnimationDetailsExpanded(index)">
                        <div class="file-name text-caption" style="word-wrap: break-word; overflow-wrap: break-word; white-space: normal; line-height: 1.2;">{{ animation.fileName }}</div>
                        <div class="fps-info text-caption grey--text">
                          {{ animation.calculatedFps ? animation.calculatedFps.toFixed(2) + ' fps' : '' }}
                        </div>
                        <!-- Forces section -->
                        <div v-if="forcesDatasets[index]" class="ml-8 mb-2">
                          <div class="d-flex align-center">
                            <v-icon small color="green" class="mr-2">mdi-arrow-up</v-icon>
                            <span class="text-caption">Forces</span>
                            <v-spacer></v-spacer>
                            <v-btn icon x-small @click="toggleForceVisibility(index)">
                              <v-icon x-small>{{ forcesVisible[String(index)] ? 'mdi-eye' : 'mdi-eye-off' }}</v-icon>
                            </v-btn>
                          </div>
                        </div>
  
                        <!-- Markers section -->
                        <div v-if="markersDatasets[index]" class="ml-8 mb-2">
                          <div class="d-flex align-center">
                            <v-icon small color="blue" class="mr-2">mdi-record-circle</v-icon>
                            <span class="text-caption">Markers</span>
                            <v-spacer></v-spacer>
                            <v-btn icon x-small @click="toggleMarkerVisibility(index)">
                              <v-icon x-small>{{ markersVisible[index] ? 'mdi-eye' : 'mdi-eye-off' }}</v-icon>
                            </v-btn>
                          </div>
                        </div>
                      </div>
                    </v-expand-transition>
  
                  </div>
                </div>
  
                <!-- Buttons row - add checkbox here -->
                <v-expand-transition>
                  <div v-show="getAnimationDetailsExpanded(index)">
                <div class="d-flex align-center ml-8" style="flex-wrap: wrap; gap: 4px;">
                  <v-tooltip bottom>
                    <template v-slot:activator="{ on, attrs }">
                      <div v-bind="attrs" v-on="on">
                        <v-checkbox
                          v-model="animation.playable"
                          hide-details
                          dense
                          color="primary"
                          class="mt-0 mr-2 playable-checkbox"
                        ></v-checkbox>
                      </div>
                    </template>
                    <span>{{ animation.playable ? 'Animation enabled' : 'Static display (visible but not animating)' }}</span>
                  </v-tooltip>
  
                  <v-menu offset-y :close-on-content-click="false">
                    <template v-slot:activator="{ on, attrs }">
                      <v-btn icon small v-bind="attrs" v-on="on" class="mr-2">
                        <v-icon small>mdi-palette</v-icon>
                      </v-btn>
                    </template>
                    <v-card class="color-picker pa-2">
  
                        <div class="d-flex align-center">
                          <v-color-picker
                            v-model="displayColors[index]"
                            :modes="['hex', 'rgba']"
                            show-swatches
                            :swatches="Array.isArray(availableColors) ? availableColors : []"
                            @input="updateSubjectColor(index, $event)"
                            class="flex-grow-1"
                            >
                          </v-color-picker>
                          <v-btn icon small @click="openEyeDropper('subject', index)" title="Pick color from screen" class="ml-2">
                            <v-icon>mdi-eyedropper-variant</v-icon>
                          </v-btn>
                        </div>
                    </v-card>
                  </v-menu>
                  <v-btn icon small class="mr-2" @click="deleteSubject(index)">
                    <v-icon small color="error">mdi-delete</v-icon>
                  </v-btn>
                  <v-btn icon small class="mr-2" @click="toggleSubjectVisibility(index)">
                    <v-icon small :color="animations[index].visible ? 'white' : 'grey'">
                      {{ animations[index].visible ? 'mdi-eye' : 'mdi-eye-off' }}
                    </v-icon>
                  </v-btn>
                  <v-tooltip bottom v-if="convertedJsonDataMap[animation.fileName]">
                    <template v-slot:activator="{ on, attrs }">
                      <v-btn
                        icon
                        small
                        class="mr-2"
                        v-bind="attrs"
                        v-on="on"
                        @click="downloadConvertedJson(index)"
                      >
                        <v-icon small>mdi-download</v-icon>
                      </v-btn>
                    </template>
                    <span>Download converted JSON file</span>
                  </v-tooltip>
                  <v-tooltip bottom>
                    <template v-slot:activator="{ on, attrs }">
                      <v-btn
                        icon
                        small
                        class="mr-2"
                        v-bind="attrs"
                        v-on="on"
                        @click="centerCameraOnAnimation(index)"
                      >
                        <v-icon small>mdi-target</v-icon>
                      </v-btn>
                    </template>
                    <span>Center camera on this animation</span>
                  </v-tooltip>
                  <v-tooltip bottom>
                    <template v-slot:activator="{ on, attrs }">
                      <v-btn
                        icon
                        small
                        class="mr-2"
                        v-bind="attrs"
                        v-on="on"
                        @click="centerModelToOrigin(index)"
                      >
                        <v-icon small>mdi-axis-arrow</v-icon>
                      </v-btn>
                    </template>
                    <span>Center model to origin</span>
                  </v-tooltip>
                  <v-menu offset-y>
                    <template v-slot:activator="{ on, attrs }">
                      <v-btn icon small v-bind="attrs" v-on="on" class="mr-2" @click="prepareTransparencyMenu(index)">
                        <v-icon small>mdi-opacity</v-icon>
                      </v-btn>
                    </template>
                    <v-card class="transparency-picker pa-3" width="250">
                      <div class="text-subtitle-2 mb-2">
                        Transparency
                        <span class="text-caption ml-2">
                          ({{ Math.round((1 - alphaValues[index]) * 100) }}%)
                        </span>
                      </div>
                      <v-slider
                        :value="(1 - alphaValues[index]) * 100"
                        @input="value => updateAlpha(index, 1 - value / 100)"
                        :min="0"
                        :max="100"
                        step="1"
                        hide-details
                        :thumb-label="true"
                        thumb-size="24"
                      >
                        <template v-slot:thumb-label="{ value }">
                          {{ Math.round(value) }}%
                        </template>
                        <template v-slot:prepend>
                          <div class="text-caption grey--text">0%</div>
                        </template>
                        <template v-slot:append>
                          <div class="text-caption grey--text">100%</div>
                        </template>
                      </v-slider>
                    </v-card>
                  </v-menu>
  
                  <v-btn
                    icon
                    small
                    class="mr-2"
                    v-if="animations[index].visible"
                    @click="openMeshDialog(index)"
                  >
                    <v-icon small>mdi-cube-outline</v-icon>
                  </v-btn>
                </div>
  
                <!-- Offset controls -->
                <div class="offset-controls mt-2" style="margin-left: 44px;">
                  <div class="d-flex align-center" style="border-bottom: 1px solid rgba(255, 255, 255, 0.12);">
                    <div class="text-caption grey--text mr-2">Position</div>
                  </div>
                  <div class="d-flex align-center mb-2" style="border-bottom: 1px solid rgba(255, 255, 255, 0.12);">
                    <div class="text-caption grey--text mr-2" style="width: 12px;">X</div>
                    <v-text-field
                      type="number"
                      :step="0.1"
                      v-model.number="animation.offset.x"
                      dense
                      @input="debouncedUpdateOffset(index, 'x', animation.offset.x)"
                      style="width: 70px"
                      class="grey--text text--darken-1"
                      hide-details
                    />
                    <div class="text-caption grey--text mx-2" style="width: 12px;">Y</div>
                    <v-text-field
                      type="number"
                      :step="0.1"
                      v-model.number="animation.offset.y"
                      dense
                      @input="debouncedUpdateOffset(index, 'y', animation.offset.y)"
                      style="width: 70px"
                      class="grey--text text--darken-1"
                      hide-details
                    />
                    <div class="text-caption grey--text mx-2" style="width: 12px;">Z</div>
                    <v-text-field
                      type="number"
                      :step="0.1"
                      v-model.number="animation.offset.z"
                      dense
                      @input="debouncedUpdateOffset(index, 'z', animation.offset.z)"
                      style="width: 70px"
                      class="grey--text text--darken-1"
                      hide-details
                    />
                  </div>
                  
                  <!-- Rotation controls -->
                  <div class="d-flex align-center" style="border-bottom: 1px solid rgba(255, 255, 255, 0.12);">
                    <div class="text-caption grey--text mr-2">Rotation (°)</div>
                    <v-btn
                      icon
                      x-small
                      @click="openRotationDialog(index)"
                      class="ml-1"
                    >
                      <v-icon x-small>mdi-rotate-3d-variant</v-icon>
                    </v-btn>
                  </div>
                  <div class="d-flex align-center">
                    <div class="text-caption grey--text mr-2" style="width: 12px;">Y</div>
                    <v-text-field
                      type="number"
                      :step="5"
                      :value="animation.rotation ? Math.round(animation.rotation.y * 180 / Math.PI) : 0"
                      dense
                      @input="debouncedUpdateAnimationRotation(index, 'y', $event)"
                      style="width: 70px"
                      class="grey--text text--darken-1"
                      hide-details
                    />
                    <div class="text-caption grey--text mx-2" style="width: 12px;">X</div>
                    <v-text-field
                      type="number"
                      :step="5"
                      :value="animation.rotation ? Math.round(animation.rotation.x * 180 / Math.PI) : 0"
                      dense
                      @input="debouncedUpdateAnimationRotation(index, 'x', $event)"
                      style="width: 70px"
                      class="grey--text text--darken-1"
                      hide-details
                    />
                    <div class="text-caption grey--text mx-2" style="width: 12px;">Z</div>
                    <v-text-field
                      type="number"
                      :step="5"
                      :value="animation.rotation ? Math.round(animation.rotation.z * 180 / Math.PI) : 0"
                      dense
                      @input="debouncedUpdateAnimationRotation(index, 'z', $event)"
                      style="width: 70px"
                      class="grey--text text--darken-1"
                      hide-details
                    />
                  </div>
                  
                  <!-- FPS Control -->
                  <div class="d-flex align-center mt-2" style="border-bottom: 1px solid rgba(255, 255, 255, 0.12);">
                    <div class="text-caption grey--text mr-2">Playback Speed</div>
                    <v-text-field
                      type="number"
                      :step="0.1"
                      :min="0.1"
                      :max="5"
                      v-model.number="animation.speedMultiplier"
                      dense
                      @input="updateAnimationSpeed(index)"
                      style="width: 70px"
                      class="grey--text text--darken-1"
                      hide-details
                    />
                    <span class="text-caption grey--text ml-2">×</span>
                  </div>
                </div>
                  </div>
                </v-expand-transition>
  
                <!-- Add mesh dialog -->
                <v-dialog
                  v-model="meshDialogs[index]"
                  max-width="400"
                >
                  <v-card>
                    <v-card-title class="text-subtitle-1">
                      Mesh Objects - {{ animation.trialName }}
                      <v-spacer></v-spacer>
                      <v-btn icon small @click="meshDialogs[index] = false">
                        <v-icon small>mdi-close</v-icon>
                      </v-btn>
                    </v-card-title>
                    <v-divider></v-divider>
                    <v-card-text class="pa-4">
                      <div class="mesh-groups">
                        <div v-for="(items, groupName) in getGroupedMeshes(index)" :key="groupName" class="mb-3">
                          <div class="group-header pa-2 d-flex align-center">
                            <v-btn icon x-small class="mr-2" @click="toggleGroupVisibility(index, groupName, items)">
                              <v-icon x-small>{{ isGroupVisible(items) ? 'mdi-eye' : 'mdi-eye-off' }}</v-icon>
                            </v-btn>
                            <strong class="flex-grow-1">{{ groupName }}</strong>
                            <v-menu offset-y :close-on-content-click="false">
                              <template v-slot:activator="{ on, attrs }">
                                <v-btn icon x-small v-bind="attrs" v-on="on" class="ml-1" title="Group transparency">
                                  <v-icon x-small>mdi-opacity</v-icon>
                                </v-btn>
                              </template>
                              <v-card class="pa-3" width="220">
                                <div class="text-caption mb-2">{{ groupName }} Transparency</div>
                                <v-slider
                                  :value="getGroupOpacityDisplay(items)"
                                  @input="value => setGroupOpacity(items, 1 - value / 100)"
                                  :min="0"
                                  :max="100"
                                  step="1"
                                  hide-details
                                  thumb-label
                                  thumb-size="20"
                                >
                                  <template v-slot:thumb-label="{ value }">{{ Math.round(value) }}%</template>
                                </v-slider>
                              </v-card>
                            </v-menu>
                          </div>
                          <div v-for="item in items" :key="item.key" class="mesh-item d-flex align-center pa-2 pl-6">
                            <v-btn icon x-small @click="toggleMeshVisibility(item.key)">
                              <v-icon x-small :color="meshes[item.key] && meshes[item.key].visible !== false ? 'white' : 'grey'">
                                {{ meshes[item.key] && meshes[item.key].visible !== false ? 'mdi-eye' : 'mdi-eye-off' }}
                              </v-icon>
                            </v-btn>
                            <v-menu offset-y :close-on-content-click="false">
                              <template v-slot:activator="{ on, attrs }">
                                <v-btn icon x-small v-bind="attrs" v-on="on" class="ml-1" title="Bone transparency">
                                  <v-icon x-small :color="getMeshItemOpacity(item.key) < 1.0 ? 'primary' : ''">mdi-opacity</v-icon>
                                </v-btn>
                              </template>
                              <v-card class="pa-3" width="220">
                                <div class="text-caption mb-2">
                                  {{ item.name }} — {{ Math.round((1 - getMeshItemOpacity(item.key)) * 100) }}% transparent
                                </div>
                                <v-slider
                                  :value="(1 - getMeshItemOpacity(item.key)) * 100"
                                  @input="value => updateMeshItemOpacity(item.key, 1 - value / 100)"
                                  :min="0"
                                  :max="100"
                                  step="1"
                                  hide-details
                                  thumb-label
                                  thumb-size="20"
                                >
                                  <template v-slot:thumb-label="{ value }">{{ Math.round(value) }}%</template>
                                </v-slider>
                              </v-card>
                            </v-menu>
                            <span class="ml-2 text-caption">{{ item.name }}</span>
                          </div>
                        </div>
                      </div>
                    </v-card-text>
                  </v-card>
                </v-dialog>
  
                <!-- Rotation dialog -->
                <v-dialog
                  v-model="rotationDialogs[index]"
                  max-width="500"
                >
                  <v-card>
                    <v-card-title class="text-subtitle-1">
                      Rotation Controls - {{ animation.trialName }}
                      <v-spacer></v-spacer>
                      <v-btn icon small @click="rotationDialogs[index] = false">
                        <v-icon small>mdi-close</v-icon>
                      </v-btn>
                    </v-card-title>
                    <v-divider></v-divider>
                    <v-card-text class="pa-4">
                      <!-- Y Axis Rotation (most common - vertical axis) -->
                      <div class="mb-4">
                        <div class="d-flex align-center mb-2">
                          <div class="text-subtitle-2 mr-2" style="min-width: 100px;">Y Axis (°):</div>
                          <v-text-field
                            type="number"
                            :step="1"
                            :value="animation.rotation ? Math.round(animation.rotation.y * 180 / Math.PI) : 0"
                            dense
                            @input="debouncedUpdateAnimationRotation(index, 'y', $event)"
                            style="width: 80px"
                            hide-details
                            outlined
                          />
                        </div>
                        <v-slider
                          :value="animation.rotation ? Math.round(animation.rotation.y * 180 / Math.PI) : 0"
                          @input="debouncedUpdateAnimationRotation(index, 'y', $event)"
                          :min="-180"
                          :max="180"
                          :step="1"
                          thumb-label
                          hide-details
                          class="mt-2"
                        ></v-slider>
                      </div>
  
                      <!-- X Axis Rotation -->
                      <div class="mb-4">
                        <div class="d-flex align-center mb-2">
                          <div class="text-subtitle-2 mr-2" style="min-width: 100px;">X Axis (°):</div>
                          <v-text-field
                            type="number"
                            :step="1"
                            :value="animation.rotation ? Math.round(animation.rotation.x * 180 / Math.PI) : 0"
                            dense
                            @input="debouncedUpdateAnimationRotation(index, 'x', $event)"
                            style="width: 80px"
                            hide-details
                            outlined
                          />
                        </div>
                        <v-slider
                          :value="animation.rotation ? Math.round(animation.rotation.x * 180 / Math.PI) : 0"
                          @input="debouncedUpdateAnimationRotation(index, 'x', $event)"
                          :min="-180"
                          :max="180"
                          :step="1"
                          thumb-label
                          hide-details
                          class="mt-2"
                        ></v-slider>
                      </div>
  
                      <!-- Z Axis Rotation -->
                      <div class="mb-2">
                        <div class="d-flex align-center mb-2">
                          <div class="text-subtitle-2 mr-2" style="min-width: 100px;">Z Axis (°):</div>
                          <v-text-field
                            type="number"
                            :step="1"
                            :value="animation.rotation ? Math.round(animation.rotation.z * 180 / Math.PI) : 0"
                            dense
                            @input="debouncedUpdateAnimationRotation(index, 'z', $event)"
                            style="width: 80px"
                            hide-details
                            outlined
                          />
                        </div>
                        <v-slider
                          :value="animation.rotation ? Math.round(animation.rotation.z * 180 / Math.PI) : 0"
                          @input="debouncedUpdateAnimationRotation(index, 'z', $event)"
                          :min="-180"
                          :max="180"
                          :step="1"
                          thumb-label
                          hide-details
                          class="mt-2"
                        ></v-slider>
                      </div>
  
                      <!-- Reset button -->
                      <div class="mt-4 text-center">
                        <v-btn
                          small
                          outlined
                          @click="resetAnimationRotation(index)"
                        >
                          <v-icon small left>mdi-refresh</v-icon>
                          Reset Rotation
                        </v-btn>
                      </div>
                    </v-card-text>
                  </v-card>
                </v-dialog>
              </div>
                </div>
              </v-expand-transition>
  
              <!-- SMPL Sequences -->
              <div
                v-for="sequence in smplSequences"
                :key="`smpl-${sequence.id}`"
                :class="['legend-item', 'mb-4', { 'active-subject': isActiveSubject('smpl', sequence.id) }]"
              >
                <div class="d-flex mb-2 align-start">
                  <div
                    class="color-box selectable"
                    :style="{ backgroundColor: formatColor(sequence.color) }"
                    @click="setActiveSubject('smpl', sequence.id)"
                  ></div>
                  <div class="ml-2" style="flex-grow: 1; min-width: 0; padding-right: 8px; overflow: hidden;">
                    <div class="d-flex align-center">
                      <div class="text-subtitle-2" style="overflow: hidden; text-overflow: ellipsis; white-space: nowrap; flex: 1;">{{ sequence.name }}</div>
                      <v-icon small class="ml-2" style="cursor: pointer; flex-shrink: 0;" @click="toggleSmplDetails(sequence.id)">{{ getSmplDetailsExpanded(sequence.id) ? 'mdi-chevron-up' : 'mdi-chevron-down' }}</v-icon>
                    </div>
                    <v-expand-transition>
                      <div v-show="getSmplDetailsExpanded(sequence.id)">
                        <div class="text-caption grey--text">
                          {{ sequence.frameCount }} frames @ {{ sequence.fps ? sequence.fps.toFixed(2) : frameRate.toFixed(2) }} fps
                        </div>
                        <div class="text-caption grey--text">
                          {{ sequence.vertexCount }} vertices, {{ sequence.jointCount }} joints
                        </div>
                      </div>
                    </v-expand-transition>
                  </div>
                  <v-expand-transition>
                    <div v-show="getSmplDetailsExpanded(sequence.id)" class="d-flex align-start" style="flex-shrink: 0;">
                  <v-btn
                    icon
                    small
                    class="mr-2"
                    @click="toggleSmplSequenceVisibility(sequence.id)"
                  >
                    <v-icon small :color="sequence.visible ? 'white' : 'grey'">
                      {{ sequence.visible ? 'mdi-eye' : 'mdi-eye-off' }}
                    </v-icon>
                  </v-btn>
                  <v-btn
                    icon
                    small
                    class="mr-2"
                    v-if="sequence.skeleton"
                    @click="toggleSmplSkeleton(sequence.id)"
                  >
                    <v-icon small>
                      {{ sequence.showSkeleton ? 'mdi-bone' : 'mdi-bone-off' }}
                    </v-icon>
                  </v-btn>
                  <v-tooltip bottom>
                    <template v-slot:activator="{ on, attrs }">
                      <v-btn
                        icon
                        small
                        class="mr-2"
                        v-bind="attrs"
                        v-on="on"
                        @click="centerSmplModelToOrigin(sequence.id)"
                      >
                        <v-icon small>mdi-axis-arrow</v-icon>
                      </v-btn>
                    </template>
                    <span>Center model to origin</span>
                  </v-tooltip>
                  <v-tooltip bottom>
                    <template v-slot:activator="{ on, attrs }">
                      <v-btn
                        icon
                        small
                        class="mr-2"
                        v-bind="attrs"
                        v-on="on"
                        @click="setActiveSubject('smpl', sequence.id)"
                      >
                        <v-icon small :color="isActiveSubject('smpl', sequence.id) ? 'cyan lighten-2' : 'grey'">
                          {{ isActiveSubject('smpl', sequence.id) ? 'mdi-crosshairs-gps' : 'mdi-crosshairs' }}
                        </v-icon>
                      </v-btn>
                    </template>
                    <span>Select as active subject</span>
                  </v-tooltip>
                  <v-btn icon small color="error" @click="removeSmplSequence(sequence.id)">
                    <v-icon small>mdi-delete</v-icon>
                  </v-btn>
                    </div>
                  </v-expand-transition>
                </div>
  
                <v-expand-transition>
                  <div v-show="getSmplDetailsExpanded(sequence.id)">
                <div class="d-flex align-center ml-8" style="flex-wrap: wrap; gap: 4px;">
                  <v-tooltip bottom>
                    <template v-slot:activator="{ on, attrs }">
                      <div v-bind="attrs" v-on="on">
                        <v-checkbox
                          :input-value="sequence.playable"
                          hide-details
                          dense
                          color="primary"
                          class="mt-0 mr-2 playable-checkbox"
                          @change="setSmplSequencePlayable(sequence.id, $event)"
                        ></v-checkbox>
                      </div>
                    </template>
                    <span>{{ sequence.playable ? 'Sequence enabled' : 'Static pose (visible but not animating)' }}</span>
                  </v-tooltip>
  
                  <v-menu offset-y :close-on-content-click="false">
                    <template v-slot:activator="{ on, attrs }">
                      <v-btn icon small v-bind="attrs" v-on="on" class="mr-2">
                        <v-icon small>mdi-palette</v-icon>
                      </v-btn>
                    </template>
                    <v-card class="color-picker pa-2">
                      <div class="d-flex align-center">
                        <v-color-picker
                          v-model="sequence.displayColor"
                          :modes="['hex', 'rgba']"
                          show-swatches
                          :swatches="Array.isArray(availableColors) ? availableColors : []"
                          @input="updateSmplSequenceColor(sequence.id, $event)"
                          class="flex-grow-1"
                        >
                        </v-color-picker>
                        <v-btn icon small @click="openEyeDropper('smpl', sequence.id)" title="Pick color from screen" class="ml-2">
                          <v-icon>mdi-eyedropper-variant</v-icon>
                        </v-btn>
                      </div>
                    </v-card>
                  </v-menu>
  
                  <v-menu offset-y>
                    <template v-slot:activator="{ on, attrs }">
                      <v-btn icon small v-bind="attrs" v-on="on" class="mr-2">
                        <v-icon small>mdi-opacity</v-icon>
                      </v-btn>
                    </template>
                    <v-card class="transparency-picker pa-3" width="250">
                      <div class="text-subtitle-2 mb-2">
                        Transparency
                        <span class="text-caption ml-2">
                          ({{ Math.round((1 - (sequence.opacity || 1)) * 100) }}%)
                        </span>
                      </div>
                      <v-slider
                        :value="(1 - (sequence.opacity || 1)) * 100"
                        @input="value => updateSmplOpacity(sequence.id, 1 - value / 100)"
                        :min="0"
                        :max="100"
                        step="1"
                        hide-details
                        :thumb-label="true"
                        thumb-size="24"
                      >
                        <template v-slot:thumb-label="{ value }">
                          {{ Math.round(value) }}%
                        </template>
                        <template v-slot:prepend>
                          <div class="text-caption grey--text">0%</div>
                        </template>
                        <template v-slot:append>
                          <div class="text-caption grey--text">100%</div>
                        </template>
                      </v-slider>
                    </v-card>
                  </v-menu>
  
                  <div class="text-caption grey--text ml-2">
                    Gender: {{ sequence.gender }}
                  </div>
                </div>
  
                <!-- Offset controls for SMPL -->
                <div class="offset-controls mt-2" style="margin-left: 44px;">
                  <div class="d-flex align-center" style="border-bottom: 1px solid rgba(255, 255, 255, 0.12);">
                    <div class="text-caption grey--text mr-2">Position</div>
                  </div>
                  <div class="d-flex align-center mb-2" style="border-bottom: 1px solid rgba(255, 255, 255, 0.12);">
                    <div class="text-caption grey--text mr-2" style="width: 12px;">X</div>
                    <v-text-field
                      type="number"
                      :step="0.1"
                      v-model.number="sequence.offset.x"
                      dense
                      @input="debouncedUpdateSmplOffset(sequence.id, 'x', sequence.offset.x)"
                      style="width: 70px"
                      class="grey--text text--darken-1"
                      hide-details
                    />
                    <div class="text-caption grey--text mx-2" style="width: 12px;">Y</div>
                    <v-text-field
                      type="number"
                      :step="0.1"
                      v-model.number="sequence.offset.y"
                      dense
                      @input="debouncedUpdateSmplOffset(sequence.id, 'y', sequence.offset.y)"
                      style="width: 70px"
                      class="grey--text text--darken-1"
                      hide-details
                    />
                    <div class="text-caption grey--text mx-2" style="width: 12px;">Z</div>
                    <v-text-field
                      type="number"
                      :step="0.1"
                      v-model.number="sequence.offset.z"
                      dense
                      @input="debouncedUpdateSmplOffset(sequence.id, 'z', sequence.offset.z)"
                      style="width: 70px"
                      class="grey--text text--darken-1"
                      hide-details
                    />
                  </div>
                  
                  <!-- Rotation controls for SMPL -->
                  <div class="d-flex align-center" style="border-bottom: 1px solid rgba(255, 255, 255, 0.12);">
                    <div class="text-caption grey--text mr-2">Rotation (°)</div>
                    <v-btn
                      icon
                      x-small
                      @click="openSmplRotationDialog(sequence.id)"
                      class="ml-1"
                    >
                      <v-icon x-small>mdi-rotate-3d-variant</v-icon>
                    </v-btn>
                  </div>
                  <div class="d-flex align-center">
                    <div class="text-caption grey--text mr-2" style="width: 12px;">Y</div>
                    <v-text-field
                      type="number"
                      :step="5"
                      :value="sequence.rotation ? Math.round(sequence.rotation.y * 180 / Math.PI) : 0"
                      dense
                      @input="debouncedUpdateSmplRotation(sequence.id, 'y', $event)"
                      style="width: 70px"
                      class="grey--text text--darken-1"
                      hide-details
                    />
                    <div class="text-caption grey--text mx-2" style="width: 12px;">X</div>
                    <v-text-field
                      type="number"
                      :step="5"
                      :value="sequence.rotation ? Math.round(sequence.rotation.x * 180 / Math.PI) : 0"
                      dense
                      @input="debouncedUpdateSmplRotation(sequence.id, 'x', $event)"
                      style="width: 70px"
                      class="grey--text text--darken-1"
                      hide-details
                    />
                    <div class="text-caption grey--text mx-2" style="width: 12px;">Z</div>
                    <v-text-field
                      type="number"
                      :step="5"
                      :value="sequence.rotation ? Math.round(sequence.rotation.z * 180 / Math.PI) : 0"
                      dense
                      @input="debouncedUpdateSmplRotation(sequence.id, 'z', $event)"
                      style="width: 70px"
                      class="grey--text text--darken-1"
                      hide-details
                    />
                  </div>
                </div>
                  </div>
                </v-expand-transition>
  
                <!-- Rotation dialog for SMPL -->
                <v-dialog
                  v-model="smplRotationDialogs[sequence.id]"
                  max-width="500"
                >
                  <v-card>
                    <v-card-title class="text-subtitle-1">
                      Rotation Controls - {{ sequence.name }}
                      <v-spacer></v-spacer>
                      <v-btn icon small @click="smplRotationDialogs[sequence.id] = false">
                        <v-icon small>mdi-close</v-icon>
                      </v-btn>
                    </v-card-title>
                    <v-divider></v-divider>
                    <v-card-text class="pa-4">
                      <!-- Y Axis Rotation -->
                      <div class="mb-4">
                        <div class="d-flex align-center mb-2">
                          <div class="text-subtitle-2 mr-2" style="min-width: 100px;">Y Axis (°):</div>
                          <v-text-field
                            type="number"
                            :step="1"
                            :value="sequence.rotation ? Math.round(sequence.rotation.y * 180 / Math.PI) : 0"
                            dense
                            @input="debouncedUpdateSmplRotation(sequence.id, 'y', $event)"
                            style="width: 80px"
                            hide-details
                            outlined
                          />
                        </div>
                        <v-slider
                          :value="sequence.rotation ? Math.round(sequence.rotation.y * 180 / Math.PI) : 0"
                          @input="debouncedUpdateSmplRotation(sequence.id, 'y', $event)"
                          :min="-180"
                          :max="180"
                          :step="1"
                          thumb-label
                          hide-details
                          class="mt-2"
                        ></v-slider>
                      </div>
  
                      <!-- X Axis Rotation -->
                      <div class="mb-4">
                        <div class="d-flex align-center mb-2">
                          <div class="text-subtitle-2 mr-2" style="min-width: 100px;">X Axis (°):</div>
                          <v-text-field
                            type="number"
                            :step="1"
                            :value="sequence.rotation ? Math.round(sequence.rotation.x * 180 / Math.PI) : 0"
                            dense
                            @input="debouncedUpdateSmplRotation(sequence.id, 'x', $event)"
                            style="width: 80px"
                            hide-details
                            outlined
                          />
                        </div>
                        <v-slider
                          :value="sequence.rotation ? Math.round(sequence.rotation.x * 180 / Math.PI) : 0"
                          @input="debouncedUpdateSmplRotation(sequence.id, 'x', $event)"
                          :min="-180"
                          :max="180"
                          :step="1"
                          thumb-label
                          hide-details
                          class="mt-2"
                        ></v-slider>
                      </div>
  
                      <!-- Z Axis Rotation -->
                      <div class="mb-2">
                        <div class="d-flex align-center mb-2">
                          <div class="text-subtitle-2 mr-2" style="min-width: 100px;">Z Axis (°):</div>
                          <v-text-field
                            type="number"
                            :step="1"
                            :value="sequence.rotation ? Math.round(sequence.rotation.z * 180 / Math.PI) : 0"
                            dense
                            @input="debouncedUpdateSmplRotation(sequence.id, 'z', $event)"
                            style="width: 80px"
                            hide-details
                            outlined
                          />
                        </div>
                        <v-slider
                          :value="sequence.rotation ? Math.round(sequence.rotation.z * 180 / Math.PI) : 0"
                          @input="debouncedUpdateSmplRotation(sequence.id, 'z', $event)"
                          :min="-180"
                          :max="180"
                          :step="1"
                          thumb-label
                          hide-details
                          class="mt-2"
                        ></v-slider>
                      </div>
  
                      <!-- Reset button -->
                      <div class="mt-4 text-center">
                        <v-btn
                          small
                          outlined
                          @click="resetSmplRotation(sequence.id)"
                        >
                          <v-icon small left>mdi-refresh</v-icon>
                          Reset Rotation
                        </v-btn>
                      </div>
                    </v-card-text>
                  </v-card>
                </v-dialog>
                
                <!-- FPS Control for SMPL -->
                <div class="d-flex align-center mt-2" style="margin-left: 44px; border-bottom: 1px solid rgba(255, 255, 255, 0.12);">
                  <div class="text-caption grey--text mr-2">Playback Speed</div>
                  <v-text-field
                    type="number"
                    :step="0.1"
                    :min="0.1"
                    :max="5"
                    v-model.number="sequence.speedMultiplier"
                    dense
                    @input="updateSmplSpeed(sequence.id)"
                    style="width: 70px"
                    class="grey--text text--darken-1"
                    hide-details
                  />
                  <span class="text-caption grey--text ml-2">×</span>
                </div>
              </div>
  
              <!-- Forces Visualization Section -->
              <div v-if="Object.keys(forcesDatasets).length > 0" class="d-flex align-center mb-4" style="cursor: pointer;" @click="showForcesDetails = !showForcesDetails">
                <div class="text-subtitle-2 mr-2">Forces</div>
                <v-spacer></v-spacer>
                <v-icon small>{{ showForcesDetails ? 'mdi-chevron-up' : 'mdi-chevron-down' }}</v-icon>
              </div>
              <v-expand-transition>
                <div v-show="showForcesDetails">
              <div v-for="(forcesData, animationIndex) in forcesDatasets" :key="`forces-${animationIndex}`" class="legend-item mb-4">
                <div class="d-flex mb-2">
                  <div class="color-box" :style="{ backgroundColor: getForceColor(animationIndex) }"></div>
                  <div class="flex-grow-1 ml-2" style="min-width: 0;">
                    <div class="text-subtitle-2">Ground Reaction Forces</div>
                    <div class="file-name text-caption" style="word-wrap: break-word; overflow-wrap: break-word; white-space: normal; line-height: 1.2;">{{ forcesData.fileName }}</div>
                    <div class="fps-info text-caption grey--text">
                      Associated with {{ animations[animationIndex]?.trialName || 'Subject ' + (parseInt(animationIndex) + 1) }}
                    </div>
                    <div class="fps-info text-caption grey--text">
                      {{ getForceArrowCount(animationIndex) }} Force Platforms
                    </div>
  
                    <!-- Current Force Values Display -->
                    <div v-if="showForces && getCurrentForceValues(animationIndex)" class="force-values mt-2 pa-2" :style="{ background: 'rgba(0, 0, 0, 0.2)', borderRadius: '4px', borderLeft: `3px solid ${getForceColor(animationIndex)}` }">
                      <div class="text-caption font-weight-bold mb-1" :style="{ color: getForceColor(animationIndex) }">Current Forces (N)</div>
                      <div v-for="(platform, platformName) in getCurrentForceValues(animationIndex)" :key="platformName" class="platform-forces mb-1">
                        <div class="text-caption font-weight-medium" style="color: #cccccc;">{{ platformName === 'R' ? 'Right Foot' : 'Left Foot' }}:</div>
                        <div class="d-flex justify-space-between text-caption" style="font-family: monospace;">
                          <span>X: {{ platform.fx.toFixed(0) }}</span>
                          <span>Y: {{ platform.fy.toFixed(0) }}</span>
                          <span>Z: {{ platform.fz.toFixed(0) }}</span>
                        </div>
                        <div class="text-caption grey--text" style="font-family: monospace;">
                          Mag: {{ platform.magnitude.toFixed(0) }}N
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
  
                <div class="mt-3 d-flex align-center ml-8">
                  <v-btn icon small class="mr-2" @click="showForces = !showForces">
                    <v-icon small :color="showForces ? 'white' : 'grey'">
                      {{ showForces ? 'mdi-eye' : 'mdi-eye-off' }}
                    </v-icon>
                  </v-btn>
  
                  <v-menu offset-y :close-on-content-click="false">
                    <template v-slot:activator="{ on, attrs }">
                      <v-btn icon small v-bind="attrs" v-on="on" class="mr-2">
                        <v-icon small>mdi-palette</v-icon>
                      </v-btn>
                    </template>
                    <v-card class="color-picker pa-2">
                      <div class="d-flex align-center">
                        <v-color-picker
                          :value="getForceDisplayColor(animationIndex)"
                          :modes="['hex', 'rgba']"
                          show-swatches
                          :swatches="Array.isArray(availableColors) ? availableColors : []"
                          @input="(color) => updateForceColor(color, animationIndex)"
                          class="flex-grow-1"
                        ></v-color-picker>
                        <v-btn icon small @click="openEyeDropper('force', animationIndex)" title="Pick color from screen" class="ml-2">
                          <v-icon>mdi-eyedropper-variant</v-icon>
                        </v-btn>
                      </div>
                    </v-card>
                  </v-menu>
  
                  <v-menu offset-y :close-on-content-click="false">
                    <template v-slot:activator="{ on, attrs }">
                      <v-btn icon small v-bind="attrs" v-on="on" class="mr-2">
                        <v-icon small>mdi-arrow-expand-all</v-icon>
                      </v-btn>
                    </template>
                    <v-card class="scale-picker pa-3" width="250">
                      <div class="text-subtitle-2 mb-2">
                        Arrow Scale
                        <span class="text-caption ml-2">
                          ({{ forceScale }})
                        </span>
                      </div>
                      <v-slider
                        v-model="forceScale"
                        :min="0.001"
                        :max="0.005"
                        step="0.001"
                        hide-details
                        :thumb-label="true"
                        thumb-size="24"
                        @input="updateForceScale"
                      >
                        <template v-slot:thumb-label="{ value }">
                          {{ (value * 1000).toFixed(0) }}
                        </template>
                        <template v-slot:prepend>
                          <div class="text-caption grey--text">Small</div>
                        </template>
                        <template v-slot:append>
                          <div class="text-caption grey--text">Large</div>
                        </template>
                      </v-slider>
                    </v-card>
                  </v-menu>
  
                  <v-menu offset-y :close-on-content-click="false">
                    <template v-slot:activator="{ on, attrs }">
                      <v-btn icon small v-bind="attrs" v-on="on" class="mr-2">
                        <v-icon small>mdi-filter</v-icon>
                      </v-btn>
                    </template>
                    <v-card class="scale-picker pa-3" width="250">
                      <div class="text-subtitle-2 mb-2">
                        Minimum Force Threshold
                        <span class="text-caption ml-2">
                          ({{ forceMinMagnitude }}N)
                        </span>
                      </div>
                      <v-slider
                        v-model="forceMinMagnitude"
                        :min="0"
                        :max="100"
                        step="1"
                        hide-details
                        :thumb-label="true"
                        thumb-size="24"
                        @input="updateForceMinMagnitude"
                      >
                        <template v-slot:thumb-label="{ value }">
                          {{ value }}N
                        </template>
                        <template v-slot:prepend>
                          <div class="text-caption grey--text">0N</div>
                        </template>
                        <template v-slot:append>
                          <div class="text-caption grey--text">100N</div>
                        </template>
                      </v-slider>
                    </v-card>
                  </v-menu>
  
                  <v-btn icon small class="mr-2" @click="clearForceArrowsForAnimation(animationIndex)">
                    <v-icon small color="error">mdi-delete</v-icon>
                  </v-btn>
                </div>
  
                <!-- Divider -->
                <v-divider class="mt-4" style="opacity: 0.2"></v-divider>
              </div>
                </div>
              </v-expand-transition>
  
              <!-- Custom Objects List -->
              <div v-if="customObjects.length > 0" class="d-flex align-center mb-4" style="cursor: pointer;" @click="showCustomObjectsDetails = !showCustomObjectsDetails">
                <div class="text-subtitle-2 mr-2">Custom Objects</div>
                <v-spacer></v-spacer>
                <v-icon small>{{ showCustomObjectsDetails ? 'mdi-chevron-up' : 'mdi-chevron-down' }}</v-icon>
              </div>
              <v-expand-transition>
                <div v-show="showCustomObjectsDetails">
              <div v-for="obj in customObjects" :key="obj.id" class="legend-item mb-4">
                <div class="d-flex mb-2">
                  <div class="color-box" :style="{ backgroundColor: obj.color }"></div>
                  <div class="ml-2" style="flex-grow: 1;">
                    <v-text-field v-model="obj.name" dense hide-details class="trial-name-input" />
                    <div class="file-name text-caption">{{ obj.name }}</div>
                  </div>
                </div>
  
                <!-- Buttons row -->
                <div class="d-flex align-center ml-8" style="flex-wrap: wrap; gap: 4px;">
                  <v-menu offset-y :close-on-content-click="false">
                    <template v-slot:activator="{ on, attrs }">
                      <v-btn icon small v-bind="attrs" v-on="on" class="mr-2">
                        <v-icon small>mdi-palette</v-icon>
                      </v-btn>
                    </template>
                    <v-card class="color-picker pa-2">
                      <div class="d-flex align-center">
                        <v-color-picker
                          v-model="objColor"
                          :modes="['hex', 'rgba']"
                          show-swatches
                          :swatches="Array.isArray(availableColors) ? availableColors : []"
                          @input="value => updateObjectColor(obj.id, '#' + value.hex)"
                          class="flex-grow-1"
                        ></v-color-picker>
                        <v-btn icon small @click="openEyeDropper('object', obj.id)" title="Pick color from screen" class="ml-2">
                          <v-icon>mdi-eyedropper-variant</v-icon>
                        </v-btn>
                      </div>
                    </v-card>
                  </v-menu>
                  <v-btn icon small class="mr-2" @click="removeCustomObject(obj.id)">
                    <v-icon small color="error">mdi-delete</v-icon>
                  </v-btn>
                  <v-btn icon small class="mr-2" @click="toggleObjectVisibility(obj.id)">
                    <v-icon small :color="isObjectVisible(obj.id) ? 'white' : 'grey'">
                      {{ isObjectVisible(obj.id) ? 'mdi-eye' : 'mdi-eye-off' }}
                    </v-icon>
                  </v-btn>
                  <v-tooltip bottom>
                    <template v-slot:activator="{ on, attrs }">
                      <v-btn
                        icon
                        small
                        class="mr-2"
                        v-bind="attrs"
                        v-on="on"
                        @click="centerCameraOnObject(obj.id)"
                      >
                        <v-icon small>mdi-target</v-icon>
                      </v-btn>
                    </template>
                    <span>Center camera on this object</span>
                  </v-tooltip>
                  <v-menu offset-y>
                    <template v-slot:activator="{ on, attrs }">
                      <v-btn icon small v-bind="attrs" v-on="on" class="mr-2" @click="prepareTransparencyMenu(index)">
                        <v-icon small>mdi-opacity</v-icon>
                      </v-btn>
                    </template>
                    <v-card class="transparency-picker pa-3" width="250">
                      <div class="text-subtitle-2 mb-2">
                        Transparency
                        <span class="text-caption ml-2">
                          ({{ Math.round((1 - obj.opacity) * 100) }}%)
                        </span>
                      </div>
                      <v-slider
                        :value="(1 - (obj.opacity || 1)) * 100"
                        @input="value => updateObjectOpacity(obj.id, 1 - value / 100)"
                        :min="0"
                        :max="100"
                        step="1"
                        hide-details
                        :thumb-label="true"
                        thumb-size="24"
                      >
                        <template v-slot:thumb-label="{ value }">
                          {{ Math.round(value) }}%
                        </template>
                        <template v-slot:prepend>
                          <div class="text-caption grey--text">0%</div>
                        </template>
                        <template v-slot:append>
                          <div class="text-caption grey--text">100%</div>
                        </template>
                      </v-slider>
                    </v-card>
                  </v-menu>
                </div>
  
                <!-- Position controls -->
                <div class="offset-controls mt-2" style="margin-left: 44px;">
                  <div class="d-flex align-center mb-2" style="border-bottom: 1px solid rgba(255, 255, 255, 0.12);">
                    <div class="text-caption grey--text mr-2">Position</div>
                    <div class="d-flex align-center">
                      <div class="text-caption grey--text mr-2" style="width: 12px;">X</div>
                      <v-text-field
                        type="number"
                        :step="0.1"
                        v-model.number="obj.position.x"
                        dense
                        @input="debouncedUpdateObjectPosition(obj.id, 'x', obj.position.x)"
                        style="width: 70px"
                        class="grey--text text--darken-1"
                        hide-details
                      />
                      <div class="text-caption grey--text mx-2" style="width: 12px;">Y</div>
                      <v-text-field
                        type="number"
                        :step="0.1"
                        v-model.number="obj.position.y"
                        dense
                        @input="debouncedUpdateObjectPosition(obj.id, 'y', obj.position.y)"
                        style="width: 70px"
                        class="grey--text text--darken-1"
                        hide-details
                      />
                      <div class="text-caption grey--text mx-2" style="width: 12px;">Z</div>
                      <v-text-field
                        type="number"
                        :step="0.1"
                        v-model.number="obj.position.z"
                        dense
                        @input="debouncedUpdateObjectPosition(obj.id, 'z', obj.position.z)"
                        style="width: 70px"
                        class="grey--text text--darken-1"
                        hide-details
                      />
                    </div>
                  </div>
  
                  <!-- Rotation controls -->
                  <div class="d-flex align-center mb-2" style="border-bottom: 1px solid rgba(255, 255, 255, 0.12);">
                    <div class="text-caption grey--text mr-2">Rotation</div>
                    <div class="d-flex align-center">
                      <div class="text-caption grey--text mr-2" style="width: 12px;">X</div>
                      <v-text-field
                        type="number"
                        :step="5"
                        :value="obj.rotation ? obj.rotation.x : 0"
                        dense
                        @input="debouncedUpdateObjectRotation(obj.id, 'x', $event)"
                        style="width: 70px"
                        class="grey--text text--darken-1"
                        hide-details
                      />
                      <div class="text-caption grey--text mx-2" style="width: 12px;">Y</div>
                      <v-text-field
                        type="number"
                        :step="5"
                        :value="obj.rotation ? obj.rotation.y : 0"
                        dense
                        @input="debouncedUpdateObjectRotation(obj.id, 'y', $event)"
                        style="width: 70px"
                        class="grey--text text--darken-1"
                        hide-details
                      />
                      <div class="text-caption grey--text mx-2" style="width: 12px;">Z</div>
                      <v-text-field
                        type="number"
                        :step="5"
                        :value="obj.rotation ? obj.rotation.z : 0"
                        dense
                        @input="debouncedUpdateObjectRotation(obj.id, 'z', $event)"
                        style="width: 70px"
                        class="grey--text text--darken-1"
                        hide-details
                      />
                    </div>
                  </div>
  
                  <!-- Scale control -->
                  <div class="d-flex align-center">
                    <div class="text-caption grey--text mr-2">Scale</div>
                    <v-text-field
                      type="number"
                      :step="0.1"
                      :min="0.1"
                      :value="obj.scale"
                      dense
                      @input="debouncedUpdateObjectScale(obj.id, $event)"
                      style="width: 70px"
                      class="grey--text text--darken-1"
                      hide-details
                    />
                  </div>
                </div>
              </div>
                </div>
              </v-expand-transition>
            </div>
  
            <!-- Standalone Marker Visualization Section (when no animations exist) -->
            <div v-if="animations.length === 0 && smplSequences.length === 0 && Object.keys(markersDatasets).length > 0" class="d-flex align-center mb-4" style="cursor: pointer;" @click="showMarkersDetails = !showMarkersDetails">
              <div class="text-subtitle-2 mr-2">Markers</div>
              <v-spacer></v-spacer>
              <v-icon small>{{ showMarkersDetails ? 'mdi-chevron-up' : 'mdi-chevron-down' }}</v-icon>
            </div>
            <v-expand-transition>
              <div v-show="showMarkersDetails" v-if="animations.length === 0 && smplSequences.length === 0 && Object.keys(markersDatasets).length > 0">
            <template v-if="animations.length === 0 && smplSequences.length === 0 && Object.keys(markersDatasets).length > 0">
              <div v-for="(markersData, animationIndex) in markersDatasets" :key="`standalone-markers-${animationIndex}`" class="legend-item mb-4">
              <div class="d-flex mb-2">
                <div class="color-box" :style="{ backgroundColor: getMarkerColor(animationIndex) }"></div>
                <div class="flex-grow-1 ml-2" style="min-width: 0;">
                  <div class="text-subtitle-2">{{ markersData.fileName || 'Motion Capture Markers' }}</div>
                  <div class="file-name text-caption grey--text" style="word-wrap: break-word; overflow-wrap: break-word; white-space: normal; line-height: 1.2;">Standalone Markers</div>
                  <div class="fps-info text-caption grey--text">
                    {{ markersData.markers.length }} Markers
                  </div>
  
                  <!-- Current Marker Values Display for standalone -->
                  <div v-if="showMarkers && selectedMarker && selectedMarker.animationIndex == animationIndex" class="marker-values mt-2 pa-2" style="background: rgba(255, 0, 0, 0.1); border-radius: 4px; border-left: 3px solid #ff0000;">
                    <div class="text-caption font-weight-bold mb-1" style="color: #ff0000;">Selected Marker</div>
                    <div class="text-caption font-weight-medium" style="color: #cccccc;">{{ selectedMarker.name }}</div>
                    <div class="d-flex justify-space-between text-caption" style="font-family: monospace;">
                      <span>X: {{ selectedMarker.position.x.toFixed(3) }}</span>
                      <span>Y: {{ selectedMarker.position.y.toFixed(3) }}</span>
                      <span>Z: {{ selectedMarker.position.z.toFixed(3) }}</span>
                    </div>
                    <div class="text-caption grey--text" style="font-family: monospace;">
                      Position (meters)
                    </div>
                  </div>
  
                  <!-- Distance Measurement Display for standalone -->
                  <div v-if="measurementMode && measurementMarkers.length > 0" class="measurement-display mt-2 pa-2" style="background: rgba(0, 255, 0, 0.1); border-radius: 4px; border-left: 3px solid #00ff00;">
                    <div class="text-caption font-weight-bold mb-1" style="color: #00ff00;">Distance Measurement</div>
                    <div v-if="measurementMarkers.length === 1" class="text-caption" style="color: #cccccc;">
                      Selected: {{ measurementMarkers[0].name }}
                      <br><span class="grey--text">Hold Cmd/Shift + Click another marker</span>
                    </div>
                    <div v-else-if="measurementMarkers.length === 2" class="text-caption" style="color: #cccccc;">
                      <div class="font-weight-medium">
                        {{ measurementMarkers[0].name }}{{ measurementMarkers[0].animationIndex !== measurementMarkers[1].animationIndex ? ' (' + getMarkerSetLabel(measurementMarkers[0].animationIndex) + ')' : '' }} ↔ {{ measurementMarkers[1].name }}{{ measurementMarkers[0].animationIndex !== measurementMarkers[1].animationIndex ? ' (' + getMarkerSetLabel(measurementMarkers[1].animationIndex) + ')' : '' }}
                      </div>
                      <div class="text-h6 mt-1" style="color: #00ff00; font-family: monospace;">{{ currentDistance.toFixed(3) }} m</div>
                      <div class="grey--text">Distance (meters)</div>
                    </div>
                  </div>
                </div>
              </div>

              <div class="mt-3 d-flex align-center ml-8">
                <v-btn icon small class="mr-2" @click="toggleMarkerVisibility(animationIndex)">
                  <v-icon small :color="getMarkerVisibility(animationIndex) ? 'white' : 'grey'">
                    {{ getMarkerVisibility(animationIndex) ? 'mdi-eye' : 'mdi-eye-off' }}
                  </v-icon>
                </v-btn>
  
                <v-menu offset-y :close-on-content-click="false">
                  <template v-slot:activator="{ on, attrs }">
                    <v-btn icon small v-bind="attrs" v-on="on" class="mr-2">
                      <v-icon small>mdi-palette</v-icon>
                    </v-btn>
                  </template>
                  <v-card class="color-picker pa-2">
                    <div class="d-flex align-center">
                      <v-color-picker
                        :value="getMarkerDisplayColor(animationIndex)"
                        :modes="['hex', 'rgba']"
                        show-swatches
                        :swatches="Array.isArray(availableColors) ? availableColors : []"
                        @input="(color) => updateMarkerColor(color, animationIndex)"
                        class="flex-grow-1"
                      ></v-color-picker>
                      <v-btn icon small @click="openEyeDropper('marker', animationIndex)" title="Pick color from screen" class="ml-2">
                        <v-icon>mdi-eyedropper-variant</v-icon>
                      </v-btn>
                    </div>
                  </v-card>
                </v-menu>
  
                <v-menu offset-y :close-on-content-click="false">
                  <template v-slot:activator="{ on, attrs }">
                    <v-btn icon small v-bind="attrs" v-on="on" class="mr-2">
                      <v-icon small>mdi-resize</v-icon>
                    </v-btn>
                  </template>
                  <v-card class="size-picker pa-3" width="250">
                    <div class="text-subtitle-2 mb-2">
                      Marker Size
                      <span class="text-caption ml-2">
                        ({{ markerSize }})
                      </span>
                    </div>
                    <v-slider
                      v-model="markerSize"
                      :min="1"
                      :max="20"
                      step="0.5"
                      hide-details
                      :thumb-label="true"
                      thumb-size="24"
                      @input="updateMarkerSize"
                    >
                      <template v-slot:thumb-label="{ value }">
                        {{ value }}
                      </template>
                      <template v-slot:prepend>
                        <div class="text-caption grey--text">Small</div>
                      </template>
                      <template v-slot:append>
                        <div class="text-caption grey--text">Large</div>
                      </template>
                    </v-slider>
                  </v-card>
                </v-menu>
  
                <v-tooltip bottom>
                  <template v-slot:activator="{ on, attrs }">
                    <v-btn icon small class="mr-2" @click="toggleMeasurementMode" :color="measurementMode ? 'success' : 'grey'" v-bind="attrs" v-on="on">
                      <v-icon small>mdi-ruler</v-icon>
                    </v-btn>
                  </template>
                  <span>{{ measurementMode ? 'Disable distance measurement' : 'Enable distance measurement' }}</span>
                </v-tooltip>
  
                <v-btn icon small class="mr-2" @click="clearMarkersForAnimation(animationIndex)">
                  <v-icon small color="error">mdi-delete</v-icon>
                </v-btn>
              </div>
  
              <!-- Divider -->
              <v-divider class="mt-4" style="opacity: 0.2"></v-divider>
              </div>
            </template>
              </div>
            </v-expand-transition>
  
            <!-- Clear All Markers Button (only show when there are multiple marker files) -->
            <div v-if="animations.length === 0 && smplSequences.length === 0 && Object.keys(markersDatasets).length > 1" class="mb-4">
              <v-btn
                color="error"
                small
                outlined
                block
                @click="clearAllMarkers"
              >
                <v-icon left small>mdi-delete-sweep</v-icon>
                Clear All Marker Files
              </v-btn>
            </div>
  
            <!-- Marker Visualization Section (only when animations exist) -->
            <div v-if="(animations.length > 0 || smplSequences.length > 0) && Object.keys(markersDatasets).length > 0" class="d-flex align-center mb-4" style="cursor: pointer;" @click="showMarkersDetails = !showMarkersDetails">
              <div class="text-subtitle-2 mr-2">Markers</div>
              <v-spacer></v-spacer>
              <v-icon small>{{ showMarkersDetails ? 'mdi-chevron-up' : 'mdi-chevron-down' }}</v-icon>
            </div>
            <v-expand-transition>
              <div v-show="showMarkersDetails">
            <template v-if="animations.length > 0 || smplSequences.length > 0">
            <div v-for="(markersData, animationIndex) in markersDatasets" :key="`markers-${animationIndex}`" class="legend-item mb-4">
              <div class="d-flex mb-2">
                <div class="color-box" :style="{ backgroundColor: getMarkerColor(animationIndex) }"></div>
                <div class="flex-grow-1 ml-2" style="min-width: 0;">
                  <div class="text-subtitle-2">{{ markersData.fileName || 'Motion Capture Markers' }}</div>
                  <div class="file-name text-caption grey--text" style="word-wrap: break-word; overflow-wrap: break-word; white-space: normal; line-height: 1.2;">Motion Capture Markers</div>
                  <div class="fps-info text-caption grey--text">
                    Associated with {{ animations[animationIndex]?.trialName || 'Subject ' + (parseInt(animationIndex) + 1) }}
                  </div>
                  <div class="fps-info text-caption grey--text">
                    {{ markersData.markers.length }} Markers
                  </div>
  
                  <!-- Current Marker Values Display -->
                  <div v-if="showMarkers && selectedMarker && selectedMarker.animationIndex == animationIndex" class="marker-values mt-2 pa-2" style="background: rgba(255, 0, 0, 0.1); border-radius: 4px; border-left: 3px solid #ff0000;">
                    <div class="text-caption font-weight-bold mb-1" style="color: #ff0000;">Selected Marker</div>
                    <div class="text-caption font-weight-medium" style="color: #cccccc;">{{ selectedMarker.name }}</div>
                    <div class="d-flex justify-space-between text-caption" style="font-family: monospace;">
                      <span>X: {{ selectedMarker.position.x.toFixed(3) }}</span>
                      <span>Y: {{ selectedMarker.position.y.toFixed(3) }}</span>
                      <span>Z: {{ selectedMarker.position.z.toFixed(3) }}</span>
                    </div>
                    <div class="text-caption grey--text" style="font-family: monospace;">
                      Position (meters)
                    </div>
                  </div>
  
                  <!-- Distance Measurement Display for animations -->
                  <div v-if="measurementMode && measurementMarkers.length > 0" class="measurement-display mt-2 pa-2" style="background: rgba(0, 255, 0, 0.1); border-radius: 4px; border-left: 3px solid #00ff00;">
                    <div class="text-caption font-weight-bold mb-1" style="color: #00ff00;">Distance Measurement</div>
                    <div v-if="measurementMarkers.length === 1" class="text-caption" style="color: #cccccc;">
                      Selected: {{ measurementMarkers[0].name }}
                      <br><span class="grey--text">Hold Cmd/Shift + Click another marker</span>
                    </div>
                    <div v-else-if="measurementMarkers.length === 2" class="text-caption" style="color: #cccccc;">
                      <div class="font-weight-medium">
                        {{ measurementMarkers[0].name }}{{ measurementMarkers[0].animationIndex !== measurementMarkers[1].animationIndex ? ' (' + getMarkerSetLabel(measurementMarkers[0].animationIndex) + ')' : '' }} ↔ {{ measurementMarkers[1].name }}{{ measurementMarkers[0].animationIndex !== measurementMarkers[1].animationIndex ? ' (' + getMarkerSetLabel(measurementMarkers[1].animationIndex) + ')' : '' }}
                      </div>
                      <div class="text-h6 mt-1" style="color: #00ff00; font-family: monospace;">{{ currentDistance.toFixed(3) }} m</div>
                      <div class="grey--text">Distance (meters)</div>
                    </div>
                  </div>
                </div>
              </div>

              <div class="mt-3 d-flex align-center ml-8">
                <v-btn icon small class="mr-2" @click="showMarkers = !showMarkers">
                  <v-icon small :color="showMarkers ? 'white' : 'grey'">
                    {{ showMarkers ? 'mdi-eye' : 'mdi-eye-off' }}
                  </v-icon>
                </v-btn>
  
                <v-menu offset-y :close-on-content-click="false">
                  <template v-slot:activator="{ on, attrs }">
                    <v-btn icon small v-bind="attrs" v-on="on" class="mr-2">
                      <v-icon small>mdi-palette</v-icon>
                    </v-btn>
                  </template>
                  <v-card class="color-picker pa-2">
                    <div class="d-flex align-center">
                      <v-color-picker
                        :value="getMarkerDisplayColor(animationIndex)"
                        :modes="['hex', 'rgba']"
                        show-swatches
                        :swatches="Array.isArray(availableColors) ? availableColors : []"
                        @input="(color) => updateMarkerColor(color, animationIndex)"
                        class="flex-grow-1"
                      ></v-color-picker>
                      <v-btn icon small @click="openEyeDropper('marker', animationIndex)" title="Pick color from screen" class="ml-2">
                        <v-icon>mdi-eyedropper-variant</v-icon>
                      </v-btn>
                    </div>
                  </v-card>
                </v-menu>
  
                <v-menu offset-y :close-on-content-click="false">
                  <template v-slot:activator="{ on, attrs }">
                    <v-btn icon small v-bind="attrs" v-on="on" class="mr-2">
                      <v-icon small>mdi-resize</v-icon>
                    </v-btn>
                  </template>
                  <v-card class="size-picker pa-3" width="250">
                    <div class="text-subtitle-2 mb-2">
                      Marker Size
                      <span class="text-caption ml-2">
                        ({{ markerSize }})
                      </span>
                    </div>
                    <v-slider
                      v-model="markerSize"
                      :min="1"
                      :max="20"
                      step="0.5"
                      hide-details
                      :thumb-label="true"
                      thumb-size="24"
                      @input="updateMarkerSize"
                    >
                      <template v-slot:thumb-label="{ value }">
                        {{ value }}
                      </template>
                      <template v-slot:prepend>
                        <div class="text-caption grey--text">Small</div>
                      </template>
                      <template v-slot:append>
                        <div class="text-caption grey--text">Large</div>
                      </template>
                    </v-slider>
                  </v-card>
                </v-menu>
  
                <v-tooltip bottom>
                  <template v-slot:activator="{ on, attrs }">
                    <v-btn icon small class="mr-2" @click="toggleMeasurementMode" :color="measurementMode ? 'success' : 'grey'" v-bind="attrs" v-on="on">
                      <v-icon small>mdi-ruler</v-icon>
                    </v-btn>
                  </template>
                  <span>{{ measurementMode ? 'Disable distance measurement' : 'Enable distance measurement' }}</span>
                </v-tooltip>
  
                <v-btn icon small class="mr-2" @click="clearMarkersForAnimation(animationIndex)">
                  <v-icon small color="error">mdi-delete</v-icon>
                </v-btn>
              </div>
  
              <!-- Divider -->
              <v-divider class="mt-4" style="opacity: 0.2"></v-divider>
            </div>
            </template>
              </div>
            </v-expand-transition>
  
  
          </div>
        </div>
      </div>
  
      <!-- c -->
      <v-btn
        icon
        dark
        class="left-sidebar-toggle"
        :class="{ 'sidebar-open': showLeftSidebar }"
        @click="showLeftSidebar = !showLeftSidebar"
        v-if="$route.query.embed !== 'true'"
      >
        <v-icon>{{ showLeftSidebar ? 'mdi-chevron-left' : 'mdi-chevron-right' }}</v-icon>
      </v-btn>
  
      <div class="viewer flex-grow-1" :class="{ 'sidebar-hidden': !showSidebar, 'left-sidebar-shown': showLeftSidebar, 'is-embedded': $route.query.embed === 'true' }" @dragover.prevent @drop.prevent="handleDrop">
        <!-- One cube-gizmo per camera panel. Position is computed dynamically
             based on the active split layout (1, 2, 3, or 4 panels). -->
        <template v-if="renderer">
          <div
            v-for="i in panelIndices"
            :key="`gizmo-${i}`"
            class="camera-controls-wrapper"
            :style="getGizmoStyle(i)"
          >
            <camera-controls
              v-if="showCameraControls"
              @setView="(v) => onPanelSetView(i, v)"
              @resetCamera="() => onPanelResetCamera(i)"
            />
          </div>
        </template>
  
        <!-- Main Content -->
        <div v-if="trial || (markerSpheres.length > 0) || (animations.length > 0) || (smplSequences.length > 0) || trialLoading || converting || conversionError || loadingMarkers || loadingSharedSession || scene || sceneInitializing || liveMode || liveStatus === 'connecting'" class="d-flex flex-column h-100">
          <div id="mocap" ref="mocap" class="flex-grow-1 position-relative">
            <!-- Vertical dividers for 2-, 3- and 4-panel split views. -->
            <div v-if="splitViewCount === 2" class="split-view-divider vertical" style="left: 50%"></div>
            <template v-if="splitViewCount === 3">
              <div class="split-view-divider vertical" style="left: 33.333%"></div>
              <div class="split-view-divider vertical" style="left: 66.666%"></div>
            </template>
            <template v-if="splitViewCount === 4">
              <div class="split-view-divider vertical" style="left: 50%"></div>
              <div class="split-view-divider horizontal" style="top: 50%"></div>
            </template>
            <!-- Conversion loading overlay on top of scene -->
            <div v-if="converting" class="conversion-overlay-scene">
              <div class="conversion-content">
                <v-progress-circular indeterminate color="indigo" size="64" width="6" />
                <div class="mt-4 text-h6 text-center white--text">
                  Converting OpenSim Files<br>
                  <span class="text-subtitle-1">This may take a moment...</span>
                </div>
              </div>
            </div>
            <!-- Shared session loading overlay on top of scene -->
            <div v-if="loadingSharedSession" class="conversion-overlay-scene">
              <div class="conversion-content">
                <v-progress-circular indeterminate color="indigo" size="64" width="6" />
                <div class="mt-4 text-h6 text-center white--text">
                  Loading Shared Visualization<br>
                  <span class="text-subtitle-1">This may take a moment...</span>
                </div>
              </div>
            </div>
          </div>
          <div
            v-if="showFirefoxWarning && $route.query.embed !== 'true'"
            id="firefox-warning"
            class="firefox-warning"
            role="alert"
          >
            Firefox may show degraded syncing between the video and 3D visualizer. For the smoothest experience, use Chrome/Safari/Brave.
          </div>
          <div class="controls-container" style="display: flex; align-items: center; padding: 0 10px;" v-if="$route.query.embed !== 'true' && !isLivestreamModeEnabled">
            <!-- Video controls on the left -->
            <VideoNavigation
              :playing="playing"
              :value="frame"
              :maxFrame="frames.length - 1"
              :disabled="videoControlsDisabled || liveMode"
              @play="togglePlay(true)"
              @pause="togglePlay(false)"
              @input="onNavigate"
              class="mr-3"
            />
            <!-- Add Loop button here -->
            <v-btn icon dark @click="toggleLooping" :disabled="videoControlsDisabled" class="mr-2">
              <v-icon :color="isLooping ? 'cyan lighten-2' : 'grey'">{{ isLooping ? 'mdi-repeat' : 'mdi-repeat-off' }}</v-icon>
            </v-btn>
            <!-- Playback speed control -->
            <div class="mr-3">
              <SpeedControl v-model="playSpeed" />
            </div>
            <!-- Time and slider on the right -->
            <div style="flex: 1; display: flex; flex-wrap: wrap; align-items: center;">
              <div style="flex: 0.1; min-width: 10px; margin-right: 5px; display: flex; align-items: center;">
                <v-text-field
                  type="number"
                  :step="0.01"
                  :value="formattedTime"
                  dark
                  style="flex: 1;"
                  @input="onChangeTime"
                  :disabled="liveMode"
                />
                <span class="ml-1 white--text">(s)</span>
              </div>
              <!-- Hide timeline slider in live mode -->
              <v-slider
                v-if="!liveMode"
                :value="frame"
                :min="0"
                :max="frames.length - 1"
                @input="onNavigate"
                hide-details
                class="mb-2"
                style="flex: 1;"
              />
            </div>
          </div>
        </div>
        <div v-else-if="trialLoading" class="flex-grow-1 d-flex align-center justify-center">
          <v-progress-circular indeterminate color="grey" size="30" width="4" />
        </div>
        <div v-else class="flex-grow-1 d-flex flex-column align-center justify-center">
          <!-- Loading overlay -->
          <div v-if="converting" class="conversion-overlay">
            <v-progress-circular indeterminate color="indigo" size="64" width="6" />
            <div class="mt-4 text-h6 text-center">
              Converting OpenSim Files<br>
              <span class="text-subtitle-1">This may take a moment...</span>
            </div>
          </div>
  
          <!-- Shared session loading overlay -->
          <div v-if="loadingSharedSession" class="conversion-overlay">
            <v-progress-circular indeterminate color="indigo" size="64" width="6" />
            <div class="mt-4 text-h6 text-center">
              Loading Shared Visualization<br>
              <span class="text-subtitle-1">This may take a moment...</span>
            </div>
          </div>
  
          <!-- Display API error message if it exists -->
          <div v-if="conversionError" class="text-center my-3">
            <v-alert type="error" dense dismissible @input="clearConversionError" prominent>
              <div class="d-flex align-center">
                <v-icon class="mr-2">mdi-alert-circle</v-icon>
                <div>
                  <div class="font-weight-bold mb-1">Conversion Error</div>
                  <div>{{ conversionError }}</div>
                </div>
              </div>
            </v-alert>
          </div>
  
          <div class="text-center drop-zone" :class="{ 'opacity-reduced': converting }" @click="openFileBrowser">
            <!-- Welcome Documentation Section -->
            <div v-if="!converting && !conversionError" class="welcome-section pa-4 text-center" style="width: 100%; max-width: 100%; box-sizing: border-box;">
              <div class="mb-4">
                <v-icon size="40" color="primary" class="mb-2">mdi-human-handsup</v-icon>
                <h1 class="text-h5 white--text mb-1">Welcome to OpenCap Visualizer</h1>
                <p class="text-body-2 grey--text">
                  Visualize and analyze human motion capture data in 3D
                </p>
              </div>
  
              <v-row class="mb-3" dense justify="center">
                <v-col cols="12" sm="6" md="4">
                  <v-card dark class="pa-3 h-100 text-center d-flex flex-column" style="background: rgba(0, 0, 0, 0.3); border: 1px solid rgba(255, 255, 255, 0.1);">
                    <v-icon size="24" color="indigo" class="mb-2 mx-auto">mdi-file-document-outline</v-icon>
                    <h3 class="text-subtitle-2 mb-2">Supported File Types</h3>
                    <div class="text-center">
                      <div class="mb-1">
                        <v-chip x-small color="indigo" dark class="mr-1">JSON</v-chip>
                        <span class="text-caption">Pre-processed motion data</span>
                      </div>
                      <div class="mb-1">
                        <v-chip x-small color="orange" dark class="mr-1">OSIM + MOT</v-chip>
                        <span class="text-caption">OpenSim models & motion</span>
                      </div>
                      <div class="mb-1">
                        <v-chip x-small color="red" dark class="mr-1">Forces</v-chip>
                        <span class="text-caption">Ground reaction forces (.mot)</span>
                      </div>
                      <div class="mb-1">
                        <v-chip x-small color="purple" dark class="mr-1">TRC</v-chip>
                        <span class="text-caption">Motion capture marker files</span>
                      </div>
                      <div class="mb-1">
                        <v-chip x-small color="cyan" dark class="mr-1">MP4/WebM</v-chip>
                        <span class="text-caption">Video files for sync</span>
                      </div>
                    </div>
                  </v-card>
                </v-col>
  
                <v-col cols="12" sm="6" md="4">
                  <v-card dark class="pa-3 h-100 text-center d-flex flex-column" style="background: rgba(0, 0, 0, 0.3); border: 1px solid rgba(255, 255, 255, 0.1);">
                    <v-icon size="24" color="green" class="mb-2 mx-auto">mdi-play-circle-outline</v-icon>
                    <h3 class="text-subtitle-2 mb-2">Quick Start</h3>
                    <div class="text-center">
                      <ol class="text-caption" style="margin: 0; padding-left: 0; list-style-position: inside;">
                        <li class="mb-1">Click "Try with Sample Files" to explore</li>
                        <li class="mb-1">Or drag & drop multiple files at once</li>
                        <li class="mb-1">Use the Import button for specific types</li>
                        <li class="mb-1">Control playback with the timeline</li>
                        <li class="mb-1">Record videos or capture screenshots</li>
                      </ol>
                    </div>
                  </v-card>
                </v-col>
              </v-row>
              
              <!-- Sample Data Button -->
              <div class="mt-4 mb-2">
                <v-btn
                  large
                  outlined
                  color="white"
                  @click.stop="showSampleSelectionDialog = true"
                  class="px-6"
                >
                  <v-icon left>mdi-play-circle</v-icon>
                  Try with Sample Files
                </v-btn>
              </div>
            </div>
  
            <div class="text-center">
              <!-- Show selected files if any, otherwise show the default prompt -->
              <div v-if="osimFile || motFile || videoFile" class="text-h6 grey--text text--darken-1 mt-4">
                <div v-if="osimFile" class="selected-file mb-2">
                  <v-chip small color="indigo" dark>{{ osimFile.name }}</v-chip>
                </div>
                <div v-if="motFile" class="selected-file mb-2">
                  <v-chip small color="indigo" dark>{{ motFile.name }}</v-chip>
                </div>
                <div v-if="videoFile" class="selected-file mb-2">
                  <v-chip small color="cyan" dark>{{ videoFile.name }}</v-chip>
                </div>
                <div v-if="osimFile && !motFile" class="missing-file-prompt">
                  Please add a .mot file to complete the pair
                </div>
                <div v-if="!osimFile && motFile" class="missing-file-prompt">
                  Please add an .osim file to complete the pair
                </div>
              </div>
              <div v-else class="text-h6 grey--text text--darken-1 mt-4">
              </div>
            </div>
          </div>
        </div>
      </div>
  
      <!-- Toggle button for sidebar -->
      <v-btn
        icon
        dark
        class="sidebar-toggle"
        :class="{ 'sidebar-open': showSidebar }"
        @click="showSidebar = !showSidebar"
        v-if="$route.query.embed !== 'true'"
      >
        <v-icon>{{ showSidebar ? 'mdi-chevron-right' : 'mdi-chevron-left' }}</v-icon>
      </v-btn>

      <!-- GitHub Repository Link -->
      <v-tooltip right>
        <template v-slot:activator="{ on, attrs }">
          <v-btn
            icon
            class="github-link-btn"
            @click.stop="openGitHubRepo"
            v-bind="attrs"
            v-on="on"
            v-if="$route.query.embed !== 'true'"
          >
            <v-icon>mdi-help-circle</v-icon>
          </v-btn>
        </template>
        <span>Any question/feedback? Click here</span>
      </v-tooltip>

      <!-- GitHub Info Dialog -->
      <GitHubInfoDialog
        v-model="showGitHubDialog"
        @open-repository="openGitHubRepository"
        @open-issues="openGitHubIssues"
      />

      <!-- Live IK Stream Info Dialog -->
      <LiveStreamInfoDialog
        v-model="showLiveStreamInfoDialog"
        @open-code-link="openLiveStreamCodeLink"
      />

      <!-- Right Panel: Controls, Legend, etc. -->
      <div class="right d-flex flex-column" :class="{ 'hidden': !showSidebar }" v-if="$route.query.embed !== 'true'">
        <!-- Recording controls -->
        <div class="recording-controls mb-4">
          <!-- Video Recording Section -->
        <div class="recording-section mb-6 pa-3" style="background: rgba(0, 0, 0, 0.3); border-radius: 8px; box-shadow: 0 2px 8px rgba(0, 0, 0, 0.3); border: 1px solid rgba(255, 255, 255, 0.1);">
            <div class="section-title mb-3" style="font-size: 0.9rem; color: rgba(255, 255, 255, 0.7);">Video Recording</div>
          <!-- Record button row with settings button -->
            <div class="d-flex align-center mb-3">
              <v-btn v-if="!isRecording" color="#EF4444" dark @click="startRecording" :disabled="isRecording" class="custom-btn" style="flex: 1;">
                <v-icon left>mdi-record</v-icon>
                Record
              </v-btn>
            <v-btn v-else color="#E53E3E" dark @click="stopRecording" class="custom-btn pulse-recording" style="flex: 1;">
                <v-icon left>mdi-stop</v-icon>
              <span class="font-weight-bold">RECORDING</span>
                <span v-if="loopCount !== Infinity" class="caption ml-1">({{ currentLoop }}/{{ loopCount }})</span>
              </v-btn>
  
            <v-btn
              small
              outlined
              color="white"
              class="ml-2 settings-text-btn"
              @click="openRecordingSettings($event)"
              :disabled="isRecording"
            >
              Settings
            </v-btn>
            </div>

          <!-- Follow skeleton (pelvis) toggle -->
          <div class="recording-follow-row d-flex align-center mb-2">
            <v-icon
              small
              class="mr-2"
              :color="followSubject ? 'cyan lighten-2' : 'grey lighten-1'"
            >
              {{ followSubject ? 'mdi-crosshairs-gps' : 'mdi-crosshairs' }}
            </v-icon>
            <span class="text-caption" style="color: rgba(255, 255, 255, 0.85);">
              Follow skeleton (pelvis)
            </span>
            <v-spacer></v-spacer>
            <v-switch
              :input-value="followSubject"
              @change="setFollowSubject"
              :disabled="!hasFollowableSubject"
              color="cyan lighten-2"
              dense
              dark
              hide-details
              class="ma-0 pa-0"
            ></v-switch>
          </div>

          <v-select
            v-if="followSubject && animations.length > 1"
            :value="followAnimationIndex"
            :items="followTargetItems"
            @change="setFollowAnimationIndex"
            label="Skeleton to follow"
            outlined
            dense
            dark
            hide-details
            class="mb-3"
          ></v-select>

          <!-- Recording settings summary -->
          <div class="d-flex align-center recording-summary">
            <div class="text-caption text-center" style="flex: 1;">
              <span class="font-weight-bold">Format:</span> {{ recordingFormat === 'webm' ? 'WebM' : 'MP4' }}
            </div>
            <div class="text-caption text-center" style="flex: 1;">
              <span class="font-weight-bold">Bitrate:</span> {{ (videoBitrate / 1000000).toFixed(0) }} Mbps
            </div>
            <div class="text-caption text-center" style="flex: 1;">
              <span class="font-weight-bold">Loops:</span> {{ loopCount === Infinity ? '∞' : loopCount }}
            </div>
          </div>

          <!-- Recording settings dialog -->
          <v-dialog
            v-model="showRecordingSettings"
            max-width="500"
          >
            <v-card class="recording-settings-dialog">
              <v-card-title>Recording Settings</v-card-title>
              <v-card-text>
                <v-row>
                  <v-col cols="12">
              <v-select
                v-model="loopCount"
                :items="[
                  {text: 'Infinite ∞', value: Infinity},
                  {text: '1 Loop', value: 1},
                  {text: '2 Loops', value: 2},
                  {text: '3 Loops', value: 3},
                  {text: '4 Loops', value: 4},
                  {text: '5 Loops', value: 5}
                ]"
                      label="Number of Loops"
                      outlined
                dense
                dark
                      hide-details="auto"
                      class="mb-4"
              ></v-select>
                  </v-col>

                  <v-col cols="12">
              <v-select
                v-model="recordingFormat"
                      :items="[
                        {text: 'WebM (Recommended)', value: 'webm'},
                        {text: 'MP4 (May be limited)', value: 'mp4'}
                      ]"
                      label="Video Format"
                      outlined
                dense
                dark
                      hide-details="auto"
                      class="mb-4"
              ></v-select>
                  </v-col>

                  <v-col cols="12">
              <v-select
                v-model="videoBitrate"
                :items="[
                  {text: '2 Mbps', value: 2000000},
                  {text: '5 Mbps', value: 5000000},
                  {text: '8 Mbps', value: 8000000},
                  {text: '12 Mbps', value: 12000000},
                  {text: '15 Mbps', value: 15000000},
                  {text: '20 Mbps', value: 20000000}
                ]"
                      label="Video Bitrate"
                      outlined
                dense
                dark
                      hide-details="auto"
                      class="mb-4"
              ></v-select>
                  </v-col>

                  <v-col cols="12">
                    <div class="d-flex align-center">
                      <v-icon
                        small
                        class="mr-2"
                        :color="followSubject ? 'cyan lighten-2' : 'grey lighten-1'"
                      >
                        {{ followSubject ? 'mdi-crosshairs-gps' : 'mdi-crosshairs' }}
                      </v-icon>
                      <span class="subtitle-2">Follow skeleton (pelvis)</span>
                      <v-spacer></v-spacer>
                      <v-switch
                        :input-value="followSubject"
                        @change="setFollowSubject"
                        :disabled="!hasFollowableSubject"
                        color="cyan lighten-2"
                        dense
                        dark
                        hide-details
                        class="ma-0 pa-0"
                      ></v-switch>
                    </div>
                    <div class="text-caption grey--text text--lighten-1 mt-1 mb-2">
                      Follows the pelvis horizontally while keeping your camera angle, zoom, and height.
                    </div>
                    <v-select
                      v-if="followSubject && animations.length > 1"
                      :value="followAnimationIndex"
                      :items="followTargetItems"
                      @change="setFollowAnimationIndex"
                      label="Skeleton to follow"
                      outlined
                      dense
                      dark
                      hide-details="auto"
                      class="mt-2 mb-2"
                    ></v-select>
                  </v-col>

                  <v-col cols="12">
                    <div class="info-box pa-3 mt-2">
                      <div class="d-flex align-center mb-2">
                        <v-icon small color="info" class="mr-2">mdi-information-outline</v-icon>
                        <span class="subtitle-2">Recording Tips</span>
                      </div>
                      <ul class="pl-4 mb-0 text-caption">
                        <li class="mb-1">Maximize your browser window for best quality</li>
                        <li class="mb-1">Use WebM format for better compatibility</li>
                        <li class="mb-1">Enable Follow skeleton (pelvis) to track moving trials horizontally</li>
                        <li>Higher bitrates produce larger files but better quality</li>
                  </ul>
                </div>
                  </v-col>
                </v-row>
              </v-card-text>
              <v-card-actions>
                <v-spacer></v-spacer>
                <v-btn color="primary" text @click="showRecordingSettings = false">Close</v-btn>
              </v-card-actions>
            </v-card>
          </v-dialog>
          </div>
  
          <!-- Image Capture Section -->
        <div class="capture-section pa-3" style="background: rgba(0, 0, 0, 0.3); border-radius: 8px; box-shadow: 0 2px 8px rgba(0, 0, 0, 0.3); border: 1px solid rgba(255, 255, 255, 0.1);">
            <div class="section-title mb-3" style="font-size: 0.9rem; color: rgba(255, 255, 255, 0.7);">Image Capture</div>
          <!-- Capture button row with settings button -->
            <div class="d-flex align-center mb-3">
              <v-btn
                color="#6B7280"
                dark
                @click="captureScreenshot"
                class="custom-btn"
                style="flex: 1;"
              >
                <v-icon left>mdi-camera</v-icon>
                Capture Image
              </v-btn>
  
            <v-btn
              small
              outlined
              color="white"
              class="ml-2 settings-text-btn"
              @click="openCaptureSettings($event)"
            >
              Settings
            </v-btn>
            </div>
  
          <!-- Capture settings summary -->
          <div class="d-flex align-center recording-summary">
            <div class="text-caption text-center" style="flex: 1;">
              <span class="font-weight-bold">Background:</span>
              {{ captureMode === 'both' ? 'Both Types' :
                 captureMode === 'normal' ? 'Normal' : 'Transparent' }}
            </div>
          </div>
  
          <!-- Image capture settings dialog -->
          <v-dialog
            v-model="showCaptureSettings"
            max-width="500"
          >
            <v-card class="recording-settings-dialog">
              <v-card-title>Image Capture Settings</v-card-title>
              <v-card-text>
                <v-row>
                  <v-col cols="12">
              <v-select
                v-model="captureMode"
                :items="[
                  {text: 'Both Types', value: 'both'},
                  {text: 'Normal', value: 'normal'},
                  {text: 'Transparent', value: 'transparent'}
                ]"
                      label="Background Type"
                      outlined
                dense
                dark
                      hide-details="auto"
                      class="mb-4"
              ></v-select>
                  </v-col>
  
                  <v-col cols="12">
                    <div class="info-box pa-3 mt-2">
                      <div class="d-flex align-center mb-2">
                        <v-icon small color="info" class="mr-2">mdi-information-outline</v-icon>
                        <span class="subtitle-2">Capture Tips</span>
            </div>
                      <ul class="pl-4 mb-0 text-caption">
                        <li class="mb-1"><b>Both Types:</b> Saves both normal and transparent versions</li>
                        <li class="mb-1"><b>Normal:</b> Standard PNG with background</li>
                        <li><b>Transparent:</b> PNG with transparent background (useful for overlays)</li>
                      </ul>
                    </div>
                  </v-col>
                </v-row>
              </v-card-text>
              <v-card-actions>
                <v-spacer></v-spacer>
                <v-btn color="primary" text @click="showCaptureSettings = false">Close</v-btn>
              </v-card-actions>
            </v-card>
          </v-dialog>
          </div>
        </div>
  
        <!-- File controls -->
        <div class="file-controls mb-4 position-relative">
          <!-- Make controls slightly transparent when loading -->
          <div :class="{ 'opacity-reduced': converting }">
            <!-- Add Share Button Here -->
            <v-btn color="#2563EB" class="mb-4 white--text custom-btn" block @click="openShareDialog" :disabled="!trial || (animations.length === 0 && smplSequences.length === 0)">
              <v-icon left>mdi-share-variant</v-icon>
              Share Visualization
            </v-btn>
  
            <!-- Keep all the file inputs but hide them -->
            <input type="file" ref="fileInput" accept=".json" style="display: none" @change="handleFileUpload" multiple />
  
            <input type="file" ref="osimMotFileInput" accept=".osim,.mot" style="display: none" @change="handleOpenSimFiles" multiple />
            <input type="file" ref="videoFileInput" accept="video/mp4,video/webm" style="display: none" @change="handleVideoUpload" />
            <input
              type="file"
              ref="objFileInput"
              accept=".obj,.gltf,.glb,.fbx,.stl,.dae"
              style="display: none"
              @change="handleModelFileSelect"
            />
            <input
              type="file"
              ref="forcesFileInput"
              accept=".mot"
              style="display: none"
              @change="handleForcesFileSelectFromImport"
            />
            <input
              type="file"
              ref="markersFileInput"
              accept=".trc"
              style="display: none"
              @change="handleMarkersFileSelectFromImport"
            />
            <input
              type="file"
              ref="geometryFolderInput"
              accept=".obj"
              style="display: none"
              webkitdirectory
              directory
              multiple
              @change="handleGeometryFolderSelect"
            />
          </div>
        </div>
  
  
        <!-- Add Import Dialog -->
        <ImportDialog
          v-model="showImportDialog"
          @select-file-type="selectFileType"
          @open-forces="openForcesDialogFromImport"
          @open-markers="openMarkersDialogFromImport"
        />

        <ModelSelectionDialog
          v-model="showModelSelectionDialog"
          :selectedModelFolder.sync="selectedModelFolder"
          :modelChoices="modelChoices"
          :customGeometryModelKey="customGeometryModelKey"
          :customGeometryFolderName="customGeometryFolderName"
          :customGeometryFileCount="customGeometryFileCount"
          @select-geometry-folder="selectGeometryFolder"
          @cancel="cancelModelSelection"
          @confirm="confirmModelSelection"
        />

        <!-- Add Forces Dialog -->
        <ForcesDialog
          v-model="showForcesDialog"
          :animations="animations"
          :smplSequences="smplSequences"
          :forcesDatasets="forcesDatasets"
          :selectedAnimationForForces.sync="selectedAnimationForForces"
          :animationOptions="animationOptions"
          :forcesFile.sync="forcesFile"
          :forceScale.sync="forceScale"
          :showForces.sync="showForces"
          :loadingForces="loadingForces"
          :availableColors="availableColors"
          :getForceColor="getForceColor"
          :getForceDisplayColor="getForceDisplayColor"
          @file-select="handleForcesFileSelect"
          @update-force-color="updateForceColor"
          @open-eye-dropper="openEyeDropper"
          @close="closeForcesDialog"
          @load="loadForcesFile"
        />

        <!-- Add Markers Dialog -->
        <MarkersDialog
          v-model="showMarkersDialog"
          :animations="animations"
          :smplSequences="smplSequences"
          :markersDatasets="markersDatasets"
          :selectedAnimationForMarkers.sync="selectedAnimationForMarkers"
          :animationOptions="animationOptions"
          :markersFile.sync="markersFile"
          :markerSize.sync="markerSize"
          :showMarkers.sync="showMarkers"
          :loadingMarkers="loadingMarkers"
          :availableColors="availableColors"
          :getMarkerColor="getMarkerColor"
          :getMarkerDisplayColor="getMarkerDisplayColor"
          @file-select="handleMarkersFileSelect"
          @update-marker-color="updateMarkerColor"
          @open-eye-dropper="openEyeDropper"
          @close="closeMarkersDialog"
          @load="loadMarkersFile"
        />

        <!-- Sample Selection Dialog -->
        <SampleSelectionDialog
          v-model="showSampleSelectionDialog"
          :availableSampleSets="availableSampleSets"
          @select-sample-set="selectSampleSet"
        />

        <!-- Share Dialog -->
        <ShareDialog
          v-model="showShareDialog"
          :shareMethod.sync="shareMethod"
          :shareUrl="shareUrl"
          :shareFileName.sync="shareFileName"
          :loadingInitialShare="loadingInitialShare"
          :generatingShareUrl="generatingShareUrl"
          :shareSettings="shareSettings"
          @copy-url="copyToClipboard"
          @open-in-new-tab="openInNewTab"
          @download-share-file="downloadShareFile"
          @generate-share-url="generateShareUrl"
        />
  
        <!-- Real-time Plotting Dialog -->
        <RealtimePlotDialog
          ref="realtimePlotDialog"
          v-model="showPlottingDialog"
          :plottingDialogPosition="plottingDialogPosition"
          :plottingDialogSize="plottingDialogSize"
          :plotUpdatesEnabled="plotUpdatesEnabled"
          :selectedPlotType.sync="selectedPlotType"
          :plotTypes="plotTypes"
          :availableVariables="availableVariables"
          :selectedVariables.sync="selectedVariables"
          :selectedMarkers.sync="selectedMarkers"
          :availableMarkers="availableMarkers"
          :animations="animations"
          :selectedPlotAnimation.sync="selectedPlotAnimation"
          :animationOptions="animationOptions"
          :plotSettings="plotSettings"
          :plotTimeRange.sync="plotTimeRange"
          :maxTime="maxTime"
          @start-drag="startDragPlotDialog"
          @start-resize="startResizePlotDialog"
          @toggle-updates="togglePlotUpdates"
          @export-plot="exportPlot"
          @update-plot-type="updatePlotType"
          @update-selected-variables="updateSelectedVariables"
          @update-selected-markers="updateSelectedMarkers"
          @update-plot-animation="updatePlotAnimation"
        />
  
        <!-- Scene Controls Card -->
        <div class="scene-section mb-4 pa-3" style="background: rgba(0, 0, 0, 0.3); border-radius: 8px; box-shadow: 0 2px 8px rgba(0, 0, 0, 0.3); border: 1px solid rgba(255, 255, 255, 0.1);">
          <div class="section-title mb-3 d-flex align-center" style="font-size: 0.9rem; color: rgba(255, 255, 255, 0.7); cursor: pointer;" @click="showSceneSettingsDetails = !showSceneSettingsDetails">
            <span>Scene Settings</span>
            <v-spacer></v-spacer>
            <v-icon small>{{ showSceneSettingsDetails ? 'mdi-chevron-up' : 'mdi-chevron-down' }}</v-icon>
          </div>
  
          <!-- Scene settings row -->
          <v-expand-transition>
            <div v-show="showSceneSettingsDetails" class="scene-settings">
            <!-- Background setting -->
            <div class="d-flex align-center mb-3">
              <div class="mr-2 text-caption" style="width: 80px; flex-shrink: 0;">Background:</div>
              <v-menu offset-y :close-on-content-click="false">
                <template v-slot:activator="{ on, attrs }">
                  <v-btn small v-bind="attrs" v-on="on" class="color-preview" :style="{ backgroundColor: backgroundColor }"></v-btn>
                </template>
                <v-card class="color-picker pa-2">
                  <div class="d-flex align-center">
                    <v-color-picker
                      v-model="backgroundColor"
                      :modes="['hex', 'rgba']"
                      show-swatches
                      :swatches="Array.isArray(backgroundColors) ? backgroundColors : []"
                      @input="updateBackgroundColor"
                      class="flex-grow-1"
                    ></v-color-picker>
                    <v-btn icon small @click="openEyeDropper('backgroundColor')" title="Pick color from screen" class="ml-2">
                      <v-icon>mdi-eyedropper-variant</v-icon>
                    </v-btn>
                  </div>
                </v-card>
              </v-menu>
            </div>
  
            <!-- Ground setting -->
            <div class="d-flex align-center mb-3">
              <div class="mr-2 text-caption" style="width: 80px; flex-shrink: 0;">Ground:</div>
              <v-menu offset-y :close-on-content-click="false">
                <template v-slot:activator="{ on, attrs }">
                  <v-btn small v-bind="attrs" v-on="on" class="color-preview" :style="{ backgroundColor: showGround ? groundColor : 'transparent', border: !showGround ? '1px dashed rgba(255,255,255,0.5)' : '1px solid rgba(255,255,255,0.3)' }"></v-btn>
                </template>
                <v-card class="color-picker pa-2">
                  <div class="d-flex align-center">
                    <v-color-picker
                      v-model="groundColor"
                      :modes="['hex', 'rgba']"
                      show-swatches
                      :swatches="Array.isArray(groundColors) ? groundColors : []"
                      @input="updateGroundColor"
                      :disabled="!showGround"
                      class="flex-grow-1"
                    ></v-color-picker>
                    <v-btn icon small @click="openEyeDropper('groundColor')" title="Pick color from screen" class="ml-2" :disabled="!showGround">
                      <v-icon>mdi-eyedropper-variant</v-icon>
                    </v-btn>
                  </div>
                  <v-divider class="my-2"></v-divider>
                  <div class="ground-controls pa-2">
                    <v-btn small text block @click="toggleGroundVisibility" class="mb-2">
                      <v-icon left small>{{ showGround ? 'mdi-eye-off' : 'mdi-eye' }}</v-icon>
                      {{ showGround ? 'Hide Ground' : 'Show Ground' }}
                    </v-btn>
                    <v-btn small text block @click="toggleGroundTexture" :disabled="!showGround" class="mb-2">
                      <v-icon left small>{{ useGroundTexture ? 'mdi-texture-box' : 'mdi-checkbox-blank-outline' }}</v-icon>
                      {{ useGroundTexture ? 'Remove Texture' : 'Use Texture' }}
                    </v-btn>
                    <v-btn small text block @click="toggleCheckerboard" :disabled="!showGround || !useGroundTexture">
                      <v-icon left small>{{ useCheckerboard ? 'mdi-grid' : 'mdi-view-grid' }}</v-icon>
                      {{ useCheckerboard ? 'Use Grid' : 'Use Checkerboard' }}
                    </v-btn>
                    <div class="mt-3">
                      <div class="text-caption mb-2">
                        Transparency: {{ Math.round((1 - groundOpacity) * 100) }}%
                      </div>
                      <v-slider
                        :value="(1 - groundOpacity) * 100"
                        @input="value => updateGroundOpacity(1 - value / 100)"
                        :min="0"
                        :max="100"
                        step="1"
                        hide-details
                        :disabled="!showGround"
                        dense
                        class="mt-0"
                      ></v-slider>
                    </div>
                    <div class="mt-3">
                      <div class="text-caption mb-2">
                        Size: {{ groundSize }}m
                      </div>
                      <v-slider
                        v-model="groundSize"
                        @input="updateGroundSize"
                        :min="2"
                        :max="500"
                        step="1"
                        hide-details
                        :disabled="!showGround"
                        dense
                        class="mt-0"
                      ></v-slider>
                    </div>
                    <div class="mt-3">
                      <div class="text-caption mb-2">
                        Height Position: {{ groundPositionY.toFixed(2) }}m
                      </div>
                      <v-slider
                        v-model="groundPositionY"
                        @input="updateGroundPosition"
                        :min="-5"
                        :max="5"
                        step="0.01"
                        hide-details
                        :disabled="!showGround"
                        dense
                        class="mt-0"
                      ></v-slider>
                    </div>
                  </div>
                </v-card>
              </v-menu>
            </div>
  
            <!-- Axes setting -->
            <div class="d-flex align-center mb-3">
              <div class="mr-2 text-caption" style="width: 80px; flex-shrink: 0;">Axes:</div>
              <v-btn icon small @click="toggleAxes" title="Toggle Axes Visibility">
                <v-icon small :color="showAxes ? 'white' : 'grey'">{{ showAxes ? 'mdi-axis-arrow' : 'mdi-axis-arrow-lock' }}</v-icon>
              </v-btn>
            </div>
  
            <!-- Camera setting -->
            <div class="d-flex align-center mb-3">
              <div class="mr-2 text-caption" style="width: 80px; flex-shrink: 0;">Camera:</div>
              <v-btn icon small @click="toggleCameraControls" title="Toggle Camera Controls Visibility">
                <v-icon small :color="showCameraControls ? 'white' : 'grey'">{{ 'mdi-cube-scan' }}</v-icon>
              </v-btn>
            </div>

            <!-- Split view layout picker (1, 2, 3 or 4 simultaneous camera views) -->
            <div class="d-flex align-center mb-3">
              <div class="mr-2 text-caption" style="width: 80px; flex-shrink: 0;">Views:</div>
              <v-btn-toggle :value="splitViewCount - 1" mandatory dense dark group color="indigo" @change="(v) => setSplitViewCount(v + 1)">
                <v-btn small title="Single view">
                  <v-icon small>mdi-square-outline</v-icon>
                </v-btn>
                <v-btn small title="Two views (side by side)">
                  <v-icon small>mdi-view-split-vertical</v-icon>
                </v-btn>
                <v-btn small title="Three views (columns)">
                  <v-icon small>mdi-view-column</v-icon>
                </v-btn>
                <v-btn small title="Four views (2x2 grid)">
                  <v-icon small>mdi-view-grid</v-icon>
                </v-btn>
              </v-btn-toggle>
            </div>

            <!-- Shadow setting -->
            <div class="d-flex align-center">
              <div class="mr-2 text-caption" style="width: 80px; flex-shrink: 0;">Shadow:</div>
              <v-btn icon small @click="toggleShadows" title="Toggle Shadow Lighting">
                <v-icon small :color="enableShadows ? 'white' : 'grey'">{{ enableShadows ? 'mdi-lightbulb-on' : 'mdi-lightbulb-off' }}</v-icon>
              </v-btn>
            </div>
            </div>
          </v-expand-transition>
        </div>
  
      <div class="mt-6"></div> <!-- Added vertical spacing -->
  
        <!-- Timelapse Controls -->
      <div class="timelapse-section mb-4 pa-3" style="background: rgba(0, 0, 0, 0.3); border-radius: 8px; box-shadow: 0 2px 8px rgba(0, 0, 0, 0.3); border: 1px solid rgba(255, 255, 255, 0.1);">
        <div class="section-title mb-3 d-flex align-center" style="font-size: 0.9rem; color: rgba(255, 255, 255, 0.7); cursor: pointer;" @click="showTimelapseDetails = !showTimelapseDetails">
          <span>Timelapse Mode</span>
          <v-spacer></v-spacer>
          <v-icon small>{{ showTimelapseDetails ? 'mdi-chevron-up' : 'mdi-chevron-down' }}</v-icon>
        </div>
  
        <v-expand-transition>
          <div v-show="showTimelapseDetails">
        <!-- Timelapse toggle with settings button -->
        <div class="d-flex align-center mb-3">
          <v-switch
            v-model="timelapseMode"
            color="indigo"
            @change="toggleTimelapseMode"
            class="mr-auto mb-0 mt-0 pt-0"
            hide-details
            style="flex: 1;"
          ></v-switch>
  
          <v-btn
            small
            outlined
            color="white"
            class="ml-2 settings-text-btn"
            @click="openTimelapseSettings($event)"
            :disabled="!timelapseMode"
          >
            Settings
          </v-btn>
            </div>
  
        <!-- Timelapse settings summary -->
        <div v-if="timelapseMode" class="d-flex align-center recording-summary">
          <div class="text-caption text-center" style="flex: 1;">
            <span class="font-weight-bold">Interval:</span> {{ timelapseInterval }} frames
          </div>
          <div class="text-caption text-center" style="flex: 1;">
            <span class="font-weight-bold">Opacity:</span> {{ Math.round(timelapseOpacity * 100) }}%
          </div>
        </div>
  
        <!-- Quick action buttons when timelapse mode is enabled -->
        <div v-if="timelapseMode" class="d-flex justify-space-between align-center mt-2">
          <v-btn small text @click="clearTimelapse" class="mt-1">
            Clear All
          </v-btn>
          <v-btn small text @click="showTimelapseManager = true" class="mt-1">
            Manage Models
          </v-btn>
        </div>
          </div>
        </v-expand-transition>
      </div>
  
      <!-- Timelapse Settings Dialog -->
      <TimelapseSettingsDialog
        v-model="showTimelapseSettings"
        :timelapseInterval.sync="timelapseInterval"
        :timelapseOpacity.sync="timelapseOpacity"
        @update-timelapse="updateTimelapse"
        @update-timelapse-opacity="updateTimelapseOpacity"
      />

        <!-- Timelapse Manager Dialog -->
        <TimelapseManagerDialog
          v-model="showTimelapseManager"
          :timelapseGroups="timelapseGroups"
          :animations="animations"
          :getMeshIdForFrame="getMeshIdForFrame"
          @delete-group="deleteTimelapseGroup"
          @delete-frame="deleteTimelapseFrame"
        />

        <!-- Kinematics Reference link -->
        <div class="text-center mt-auto pt-2">
          <v-btn small outlined color="blue lighten-1" to="/kinematics" block>
            <v-icon left small>mdi-human-handsup</v-icon>
            Kinematics Reference
          </v-btn>
        </div>

        <!-- Credits -->
        <div class="credits pt-2 text-center">
          <div class="text-caption grey--text text--lighten-1">
            Developed by <a href="https://www.linkedin.com/in/selim-gilon/" target="_blank" class="text-decoration-none">Selim Gilon</a><br>
            Based on OpenCap<br>
            <span class="text-caption grey--text text--darken-1">© 2025 PhD Research</span>
          </div>
        </div>

        <!-- Load Object Dialog -->
        <LoadObjectDialog
          v-model="showLoadObjectDialog"
          :objFile.sync="objFile"
          :objPosition="objPosition"
          :objScale.sync="objScale"
          :objColor.sync="objColor"
          :availableColors="availableColors"
          @load="loadCustomObject"
        />

        <!-- Custom Objects Manager Dialog -->
        <CustomObjectsManagerDialog
          v-model="showCustomObjectsManager"
          :customObjects="customObjects"
          :isObjectVisible="isObjectVisible"
          @toggle-visibility="toggleObjectVisibility"
          @remove="removeCustomObject"
        />
      </div>

      <!-- Live stream overlays -->
      <LiveStreamOverlays
        :liveMode="liveMode"
        :liveNotifications="liveNotifications"
        :liveTrialScores="liveTrialScores"
        :liveRepetition="liveRepetition"
        :liveRepetitionDisplay="liveRepetitionDisplay"
        :liveNotificationColor="liveNotificationColor"
        :liveNotificationIcon="liveNotificationIcon"
        @dismiss-notification="dismissLiveNotification"
        @hide-trial-scores="hideLiveTrialScores"
      />
    </div>
  </template>
  
  <script>
  import liveCaptureCamera from '@/mixins/liveCaptureCamera'
  import forcesAndMarkersMixin from '@/mixins/forcesAndMarkersMixin'
  import shareMixin from '@/mixins/shareMixin'
  import liveStreamMixin from '@/mixins/liveStreamMixin'
  import sceneEnvironmentMixin from '@/mixins/sceneEnvironmentMixin'
  import timelapseMixin from '@/mixins/timelapseMixin'
  import customObjectsMixin from '@/mixins/customObjectsMixin'
  import cameraAndSplitViewMixin from '@/mixins/cameraAndSplitViewMixin'
  import plottingMixin from '@/mixins/plottingMixin'
  import smplSequenceMixin from '@/mixins/smplSequenceMixin'
  import animationPlaybackMixin from '@/mixins/animationPlaybackMixin'
  import fileImportMixin from '@/mixins/fileImportMixin'
  import recordingAndVideoMixin from '@/mixins/recordingAndVideoMixin'
  import subjectAppearanceAndSettingsMixin from '@/mixins/subjectAppearanceAndSettingsMixin'
  import * as THREE from 'three'
  import * as THREE_OC from '@/orbitControls'
  import VideoNavigation from '@/components/ui/VideoNavigation'
  import SpeedControl from '@/components/ui/SpeedControl'
  import CameraControls from '@/components/ui/CameraControls' // Added import
  import GitHubInfoDialog from '@/components/session/GitHubInfoDialog'
  import LiveStreamInfoDialog from '@/components/session/LiveStreamInfoDialog'
  import ImportDialog from '@/components/session/ImportDialog'
  import ModelSelectionDialog from '@/components/session/ModelSelectionDialog'
  import ForcesDialog from '@/components/session/ForcesDialog'
  import MarkersDialog from '@/components/session/MarkersDialog'
  import SampleSelectionDialog from '@/components/session/SampleSelectionDialog'
  import ShareDialog from '@/components/session/ShareDialog'
  import TimelapseSettingsDialog from '@/components/session/TimelapseSettingsDialog'
  import TimelapseManagerDialog from '@/components/session/TimelapseManagerDialog'
  import LoadObjectDialog from '@/components/session/LoadObjectDialog'
  import CustomObjectsManagerDialog from '@/components/session/CustomObjectsManagerDialog'
  import LiveStreamOverlays from '@/components/session/LiveStreamOverlays'
  import RealtimePlotDialog from '@/components/session/RealtimePlotDialog'
  import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js'
  import { LineGeometry } from 'three/examples/jsm/lines/LineGeometry.js'
  import { Line2 } from 'three/examples/jsm/lines/Line2.js'
  import { ref, onMounted, onBeforeUnmount, nextTick } from 'vue';
  import { apiError } from '@/util/ErrorMessage.js';
  import {
    buildMhrMesh,
    centerCameraOnMhrSequence,
    disposeMhrSequence,
    appendLiveMhrFrame as appendLiveMhrFramePayload,
    trimLiveMhrMotionBuffers,
    updateMhrSequenceFrame,
  } from '@/util/mhrMesh.js';
  import {
    buildPose,
    getPelvisPose,
    followSubjectHorizontally,
    snapFollowToSubject,
  } from '@/util/cameraViews.js';
  import {
    objLoader,
    gltfLoader,
    fbxLoader,
    stlLoader,
    colladaLoader,
  } from '@/util/threeLoaders.js';
  import {
    smplAxios as axiosInstance,
    SMPL_SKELETON_EDGES,
  } from '@/util/smplService.js';
  import {
    compressAnimationData,
    decompressAnimationData,
    compressShareData,
    decompressShareData,
  } from '@/util/shareCompression.js';
  
  export default {
      name: 'Session',
      mixins: [
          liveCaptureCamera,
          forcesAndMarkersMixin,
          shareMixin,
          liveStreamMixin,
          sceneEnvironmentMixin,
          timelapseMixin,
          customObjectsMixin,
          cameraAndSplitViewMixin,
          plottingMixin,
          smplSequenceMixin,
          animationPlaybackMixin,
          fileImportMixin,
          recordingAndVideoMixin,
          subjectAppearanceAndSettingsMixin,
      ],
      components: {
          VideoNavigation,
          SpeedControl,
          CameraControls, // Register component
          GitHubInfoDialog,
          LiveStreamInfoDialog,
          ImportDialog,
          ModelSelectionDialog,
          ForcesDialog,
          MarkersDialog,
          SampleSelectionDialog,
          ShareDialog,
          TimelapseSettingsDialog,
          TimelapseManagerDialog,
          LoadObjectDialog,
          CustomObjectsManagerDialog,
          LiveStreamOverlays,
          RealtimePlotDialog,
      },
      data() {
          return {
              trial: null,
              frames: [],
              trialLoading: false,
              synced: false,
              camera: null,
              scene: null,
              renderer: null,
              controls: null,
              meshes: {},
              frame: 0,
              time: 0,
              playing: false,
              resizeObserver: null,
              animations: [], // Array to store multiple animations
              smplSequences: [], // SMPL sequence animations
              nextSmplSequenceId: 1,
              mhrSequences: [], // MHR (Momentum Human Rig) mesh sequences
              nextMhrSequenceId: 1,
              frameRate: 60,
              lastFrameTime: 0,
              frameAccumulator: 0,
              playSpeed: 1, // Playback speed multiplier
              // Maximum number of frames to keep in live streaming mode to prevent unbounded growth.
              maxLiveFrames: 5,
          showRecordingSettings: false, // Controls recording settings dialog
          showCaptureSettings: false, // Controls image capture settings dialog
              animateLoopStarted: false,
              colors: [
                  new THREE.Color(0xd3d3d3),  // Changed from Green to Light Grey (211, 211, 211)
                  new THREE.Color(0x4995e0),  // Changed from Orange to RGB(73, 149, 224)
                  new THREE.Color(0xe35335),  // Changed from Red to RGB(227, 83, 53)
                  new THREE.Color(0x0000ff),  // Blue
                  new THREE.Color(0xffff00),  // Yellow
                  new THREE.Color(0xff00ff),  // Magenta
                  new THREE.Color(0x00ffff),  // Cyan
                  new THREE.Color(0x8000ff),  // Purple
              ],
              mediaRecorder: null,
              recordedChunks: [],
              isRecording: false,
              loopCount: Infinity, // Default to Infinite
              currentLoop: 0,
              followSubject: false, // Follow skeleton horizontally based on pelvis
              followSmoothedLookAt: null, // Smoothed XZ look-at target for pelvis follow
              followAnimationIndex: 0, // Animation index to follow when multiple skeletons are loaded // Stays 0 for infinite
              isLooping: true, // Add this for playback looping
              textSprites: {}, // Store text sprites for each animation
              recordingFileName: 'animation-recording.webm', // Add default filename
              recordingFormat: 'webm', // Default recording format
              availableColors: [
                  'original',  // Change 'transparent' to 'original'
                  '#00ff00', // Green
                  '#ff0000', // Red
                  '#0000ff', // Blue
                  '#ffff00', // Yellow
                  '#ff00ff', // Magenta
                  '#00ffff', // Cyan
                  '#ff8000', // Orange
                  '#8000ff', // Purple
                  '#ffffff', // White
                  '#808080', // Gray
                  '#ff8080', // Light Red
                  '#80ff80', // Light Green
                  '#8080ff', // Light Blue
                  '#ff80ff', // Light Pink
                  '#80ffff', // Light Cyan
                  '#ffa040', // Light Orange
              ],
              backgroundColors: [
                  '#000000',
                  '#111111',
                  '#1a1a1a',
                  '#222222',
                  '#333333',
                  '#4d4d4d',
                  '#666666',
                  '#808080',
                  '#999999',
                  '#b3b3b3',
                  '#cccccc',
                  '#e6e6e6',
                  '#ffffff',
              ],
              groundColors: [
                  '#cccccc',
                  '#ffffff',
                  '#e6e6e6',
                  '#b3b3b3',
                  '#999999',
                  '#666666',
                  '#333333',
                  '#000000',
                  '#d9f2d9',
                  '#b3e6b3',
                  '#8cd98c',
                  '#d9d9f2',
                  '#b3b3e6',
                  '#8c8cd9',
                  '#6666cc',
              ],
              backgroundColor: '#FFFFFF',
              groundColor: '#cccccc',
              groundOpacity: 1.0,
              groundPositionY: 0,
              groundSize: 200,
              useGroundTexture: true,
              groundMesh: null,
              groundTexture: null,
              useCheckerboard: true,
              gridTexture: null,
              showGround: true,
              alphaValues: [], // Array to store alpha values for each animation
              lights: { hemisphere: null, directionals: [] }, // Store light references
              enableShadows: true, // Toggle for shadows (off = current lights, on = shadow-enabled lights)
              osimFile: null,
              motFile: null,
              converting: false,
              loadingSharedSession: false,
              // apiUrl: 'http://localhost:8000/convert-opensim-to-visualizer-json',
              apiUrl: 'https://opensim-to-visualizer-api.onrender.com/convert-opensim-to-visualizer-json',
              convertedJsonDataMap: {}, // Map to store converted JSON data keyed by filename
              showRgbPicker: false,
              rgbValues: [],
              // Add new timelapse properties
              timelapseMode: false,
              timelapseInterval: 5,
              timelapseMeshes: {}, // Store timelapse meshes
              timelapseFrameCount: 0, // Track number of frames in timelapse
              timelapseOpacity: 0.3, // Default opacity for timelapse models
              showTimelapseManager: false,
            showTimelapseSettings: false, // Controls timelapse settings dialog
              timelapseGroups: {}, // Organized by animation index and frame numbers
              timelapseCounter: null, // Use sequential counter for mesh IDs
              captureMode: 'both', // Options: 'both', 'normal', 'transparent'
              videoBitrate: 20000000, // Video recording bitrate in bits per second (20 Mbps max quality default)
              conversionError: null, // Add this line to store API error message
              sceneInitializing: false, // Flag to track scene initialization
              isHeadlessMode: false,
              isHeadlessFastMode: false,
              syncMode: 'none',
              syncReferenceFrame: 0,

              // Video preview props
              videoFile: null,
              videoUrl: null,
              videoMinimized: false,
              videoDuration: 0,
              videoFrameRate: 30, // Default estimate
              videoOverlayMode: true,
              videoOverlayOpacity: 0.65,
              videoPosition: { x: 20, y: 20 }, // Default position
              videoSize: { width: 300, height: 'auto' }, // Default size
              isDragging: false,
              isResizing: false,
              dragOffset: { x: 0, y: 0 },
              resizeStartPosition: { x: 0, y: 0 },
              resizeStartSize: { width: 0, height: 0 },
              // Live OpenCap camera preview (WebSocket JPEG frames)
              liveCameraPreviewVisible: false,
              liveCameraPreviewClosed: false,
              liveCameraPreviewUrl: null,
              liveCameraPreviewMinimized: false,
              liveCameraPreviewPosition: {
                x: Math.max(20, (typeof window !== 'undefined' ? window.innerWidth : 1280) - 340),
                y: 20
              },
              liveCameraPreviewSize: { width: 300, height: 'auto' },
              liveCameraPreviewDragging: false,
              liveCameraPreviewResizing: false,
              liveCameraPreviewDragOffset: { x: 0, y: 0 },
              liveCameraPreviewResizeStart: { x: 0, y: 0, width: 0 },
              liveCameraPreviewObjectUrl: null,
              showSidebar: false, // Add this line to control sidebar visibility
              meshDialogs: {}, // Add this line to store mesh dialog states
              meshOpacities: {}, // per-mesh opacity: { [meshKey]: number 0-1 }
              recentSubjectColors: [], // Store recent colors used for subjects
              maxRecentColors: 8, // Maximum number of recent colors to store
              activeSubject: null,
              cameraIntrinsics: null,
              cameraDistortion: null,
              cameraImageSize: null,
              videoPlane: null,
              videoTexture: null,
              cameraExtrinsicsMap: {}, // Store camera extrinsics per sequence for video plane positioning
              videoPlaneExtrinsicsKey: null, // Track which extrinsics key has been applied to prevent recalculation
              videoPlaneFrameCache: null, // Cache of the most recent computed video plane frame for reuse
              videoPlaneBaseWidth: null, // Store base width derived from intrinsics to support scaling
              videoPlaneWidthLockedByUser: false, // Track if the user has overridden automatic width sizing
              suppressVideoPlaneWidthWatcher: false, // Prevent recursive watcher triggers when updating width programmatically
              videoPlaneDistanceLockedByUser: false, // Track if distance slider has been manually overridden
              suppressVideoPlaneDistanceWatcher: false, // Prevent recursive distance watcher feedback
              videoPlaneSettings: {
                visible: false,
                followCamera: true,
                width: 3,
                distance: 3,
                opacity: 0.95
              },
              videoChromaKey: {
                enabled: false,
                color: '#00ff00',
                similarity: 0.45,
                smoothness: 0.1,
                spill: 0.1
              },
  
              displayColors: [], // For v-color-picker visual representation
              showLoadObjectDialog: false, // Add this line to control the load object dialog
              objFile: null,
              objPosition: { x: 0, y: 0, z: 0 },
              objScale: 1,
              objColor: '#ffffff',
              customObjects: [], // Track loaded custom objects
              showCustomObjectsManager: false, // Dialog to manage custom objects
            showLeftSidebar: true, // Left sidebar (Files, Live IK Stream)
              showImportDialog: false, // Add this line to control the import dialog
              showModelSelectionDialog: false,
              selectedModelForImport: null,
              selectedModelFolder: 'LaiArnold',
              pendingModelSelectionResolve: null,
              geometryFallbackNotified: false,
              customGeometryFallbackNotified: false,
              customGeometryModelKey: '__uploaded_geometry__',
              customGeometryFilesByBaseName: {},
              customGeometryFolderName: '',
              customGeometryFileCount: 0,
              modelChoices: [
                { name: 'Lai Arnold', folder_name: 'LaiArnold', enabled: true },
                { name: 'Hu Shoulder', folder_name: 'Hu_ISB_shoulder', enabled: true },
                { name: 'LaiUhlrich + Hu', folder_name: 'LaiUhlrich_Hu', enabled: true },
                { name: 'Upload Geometry Folder', folder_name: '__uploaded_geometry__', enabled: true },
                { name: 'Placeholder Model 3', folder_name: 'placeholder_model_3', enabled: false },
                // { name: 'Placeholder Model 4', folder_name: 'placeholder_model_4', enabled: false },
                // { name: 'Placeholder Model 5', folder_name: 'placeholder_model_5', enabled: false },
                // { name: 'Placeholder Model 6', folder_name: 'placeholder_model_6', enabled: false }
              ],
              // Combined model: prefer Hu shoulder meshes, then LaiArnold, then generic S3 root
              combinedModelGeometryFolders: {
                LaiUhlrich_Hu: ['Hu_ISB_shoulder', 'LaiArnold'],
              },
  
              showAxes: false, // Add this line to control axes visibility
              axesGroup: null, // Add this line to store the axes group
              showCameraControls: false, // Add this line to control camera controls visibility
              // --- Split View (multi-camera) state ---
              // splitViewCount: 1 = single, 2 = 1x2, 3 = 1x3, 4 = 2x2.
              splitViewCount: 1,
              // Auxiliary cameras/controls. Their length is (splitViewCount - 1).
              // The primary camera/controls (this.camera/this.controls) is panel index 0.
              auxCameras: [],
              auxControls: [],
              // Per-panel horizontal mirror flags (indexed 0..3 matching panel index).
              panelMirrored: [false, false, false, false],
              animationDurationInSeconds: 0, // Duration for headless recording
              // Share functionality
              showShareDialog: false,
              shareUrl: '',
              shareId: null, // Add this to store the generated shareId
              shareUrlSize: 0,
              shareMethod: 0, // 0 for URL, 1 for file
              shareFileName: 'visualization-share',
              shareSettings: {
                  includeCamera: true,
                  includeColors: true,
                  includeSettings: true,
                  includeCurrentFrame: true
              },
              generatingShareUrl: false,
              loadingInitialShare: false,
              // Debounce timers for offset updates
              offsetUpdateTimers: {},
              rotationUpdateTimers: {},
              objectUpdateTimers: {},
              rotationDialogs: {},
              smplRotationDialogs: {},
  
              // Real-time plotting properties
              showPlottingDialog: false,
              plotChart: null,
              plotUpdatesEnabled: true,
              plottingDialogPosition: { x: 100, y: 100 },
              plottingDialogSize: { width: 1000, height: 600 },
              isDraggingPlotDialog: false,
              isResizingPlotDialog: false,
              plotDragOffset: { x: 0, y: 0 },
              plotResizeStartPosition: { x: 0, y: 0 },
              plotResizeStartSize: { width: 0, height: 0 },
              
              // GitHub dialog
              showGitHubDialog: false,
              
              // Live IK Stream info dialog
              showLiveStreamInfoDialog: false,
  
              // Plot configuration
              selectedPlotType: null,
              selectedVariables: [],
              selectedMarkers: [],
              selectedPlotAnimation: 0,
              plotTimeRange: [0, 10],
              plotSettings: {
                showGrid: true,
                showLegend: true,
                showCurrentTime: true
              },
  
              // Plot data
              plotData: {
                labels: [],
                datasets: []
              },
              // Live IK streaming over WebSocket
              liveMode: false,
              isLivestreamModeEnabled: false, // persists through socket drops; only reset on explicit disconnect
              liveUrl: 'ws://localhost:8765',
              liveSocket: null,
              liveStatus: 'disconnected', // 'connecting' | 'connected' | 'error'
              liveAutoConnect: true, // probe localhost and connect automatically when a server appears
              liveAutoConnectTimer: null, // internal retry timer handle
              liveAnimationIndices: {}, // map from subject ID -> animation index (supports multiple subjects)
              liveSmplIndices: {}, // map from live SMPL subject ID -> smplSequences[].id
              liveMhrIndices: {}, // map from live MHR subject ID -> mhrSequences[].id
              liveMessageQueue: Promise.resolve(), // serializes init before frames (async handleLiveInit)
              liveBodyStyle: {}, // map from subject ID -> { bodyName: { visible, color } }
              liveBodyStyleDirty: false, // avoid reapplying live mesh style every render tick
              liveSubjectVisibility: {}, // map from subject ID -> boolean (true = visible)
              liveSubjectIds: [], // ordered list of connected subject IDs (for UI)
              liveCameraCentered: false, // true once the camera has been centered on the subject's real position
              // Render-rate easing plus bounded prediction between streamed poses.
              liveVisualInterpolation: true,
              livePrevKeyframeArrivalPerf: null,
              liveLastKeyframeArrivalPerf: null,
              liveLastVisualUpdatePerf: null,
              liveObservedHz: null,
              liveNominalHz: null,
              liveCaptureToScreenLowerBoundMs: null,
              livePhoneCaptureDeliveryMs: null,
              livePhoneServerHoldMs: null,
              liveHostFrameLatencyMs: null,
              liveHostProcessingLatencyMs: null,
              liveTransportLatencyMs: null,
              liveBrowserQueueLatencyMs: null,
              livePendingLatencySample: null,
              liveNotifications: [],
              liveNotificationTimers: {},
              liveNotificationIdCounter: 0,
              liveTrialScores: { show: false, scores: [], labels: [], title: '', colors: [] },
              liveTrialScoresTimer: null,
              liveRepetition: { show: false, current: 0, total: 0 },
              liveTarget: {
                enabled: false,
                streamControlled: false,
                subjectId: null,
                objectType: 'sphere',
                size: 0.15,
                position: { x: 0.5, y: 1.0, z: 0 },
                rotation: { x: 0, y: 0, z: 0 },
                color: '#ff3b30',
                opacity: 0.9
              },
              liveTargetObjectTypes: [
                { text: 'Sphere', value: 'sphere' },
                { text: 'Box', value: 'box' },
                { text: 'Cylinder', value: 'cylinder' },
                { text: 'Ring', value: 'ring' }
              ],
              liveTargetMesh: null,
              liveAudioContext: null,
              liveTargetHit: false,
              liveTargetRestColor: null,
              liveTargetSuccessSoundAt: 0,
              showLiveStreamDetails: true, // Toggle for Live IK Stream section
              showSyncDetails: false, // Toggle for Sync section
              showAnimationsDetails: true, // Toggle for Animations section (default true since it's the main content)
              showForcesDetails: true, // Toggle for Forces section (default true)
              showVideoDetails: false, // Toggle for Video section (default false - collapsed)
              showMarkersDetails: true, // Toggle for Markers section (default true)
              showCustomObjectsDetails: true, // Toggle for Custom Objects section (default true)
              showSceneSettingsDetails: false, // Toggle for Scene Settings section
              showTimelapseDetails: false, // Toggle for Timelapse Mode section
              animationDetailsExpanded: {}, // Track expanded state for each animation item
              smplDetailsExpanded: {}, // Track expanded state for each SMPL sequence
              // Forces visualization properties
              showForcesDialog: false,
              forcesFile: null,
              forcesDatasets: {}, // Object to store multiple force datasets by animation index
              forceArrows: [], // Array to store force arrow objects
              showForces: true,
              forceScale: 0.001, // Scale factor for force arrows
              forceMinMagnitude: 50, // Minimum force magnitude threshold in Newtons
                    forceColors: {}, // Object to store colors per animation index
      forceDisplayColors: {}, // Object to store display colors for v-color-picker by animation index
              loadingForces: false,
              selectedAnimationForForces: 0,
              // Sample selection dialog
              showSampleSelectionDialog: false,
              availableSampleSets: [
                { id: 'STS', name: 'Sit-to-Stand', description: 'Sit-to-stand on chair' },
                { id: 'squat', name: 'Squats', description: 'Squat exercise movements' },
                { id: 'walk', name: 'Walking 1', description: 'Normal walking' },
                { id: 'walk_ts', name: 'Walking 2', description: 'Walking with disability' },
              ],
              // Marker visualization properties
              showMarkersDialog: false,
              markersFile: null,
              markersDatasets: {}, // Object to store multiple marker datasets by animation index
              markerSpheres: [], // Array to store marker sphere objects
              showMarkers: true,
              markerSize: 10, // Size of marker spheres
              markerColors: {}, // Object to store marker colors by animation index
              markerDisplayColors: {}, // Object to store display colors for v-color-picker by animation index
              loadingMarkers: false,
              selectedAnimationForMarkers: 0,
              selectedMarker: null, // Currently selected marker for sidebar display
              markerLabels: {}, // Store marker label sprites
              markerTimeData: null, // Store marker time data for syncing
              // Distance measurement properties
              measurementMode: false, // Whether measurement mode is active
              measurementMarkers: [], // Array to store selected markers for measurement (max 2)
              measurementLine: null, // Line object connecting the two markers
              currentDistance: 0, // Current distance between markers
              forcesVisible: {}, // Per-animation force visibility
              markersVisible: {}, // Per-animation marker visibility
          }
      },
              computed: {
        videoControlsDisabled() {
          return (!this.trial && this.markerSpheres.length === 0) || this.frames.length === 0
        },
        // True when more than one camera panel is active.
        splitView() {
          return this.splitViewCount > 1;
        },
        // Returns indices [0, 1, ..., splitViewCount-1] used by the cube-gizmo v-for.
        panelIndices() {
          const arr = [];
          for (let i = 0; i < this.splitViewCount; i++) arr.push(i);
          return arr;
        },
        followTargetItems() {
          return this.animations.map((anim, index) => ({
            text: anim.trialName || anim.fileName || `Skeleton ${index + 1}`,
            value: index
          }));
        },
        hasFollowableSubject() {
          return (
            this.animations.length > 0 ||
            this.smplSequences.length > 0 ||
            this.mhrSequences.length > 0
          );
        },
        formattedTime() {
          // Round time to 2 decimal places for display
          return parseFloat(this.time).toFixed(2);
        },
        frameRateDisplay() {
          return Number.isFinite(this.frameRate) ? this.frameRate.toFixed(2) : '—';
        },
        liveStreamHzDisplay() {
          const observed = Number.isFinite(this.liveObservedHz)
            ? `${this.liveObservedHz.toFixed(0)} Hz`
            : '—';
          const nominal = Number.isFinite(this.liveNominalHz)
            ? `${this.liveNominalHz.toFixed(0)} Hz nominal`
            : null;
          return nominal ? `${observed} (${nominal})` : observed;
        },
        liveRepetitionDisplay() {
          if (!this.liveRepetition || !this.liveRepetition.show) return '';
          return `${this.liveRepetition.current}/${this.liveRepetition.total}`;
        },
        formattedVideoDuration() {
          if (!Number.isFinite(this.videoDuration) || this.videoDuration <= 0) {
            return '0:00';
          }
          const totalSeconds = Math.max(0, this.videoDuration);
          const minutes = Math.floor(totalSeconds / 60);
          const seconds = Math.floor(totalSeconds % 60);
          return `${minutes}:${seconds.toString().padStart(2, '0')}`;
        },
        syncModeOptions() {
          return [
            { text: 'No Sync', value: 'none' },
            { text: 'Align by Time', value: 'time' },
            { text: 'Align by Reference Frame', value: 'frame' }
          ];
        },
        maxFrameIndex() {
          return (Array.isArray(this.frames) && this.frames.length > 0)
            ? this.frames.length - 1
            : 0;
        },
  
        animationOptions() {
          // Create options for animation selection in forces dialog
          return this.animations.map((animation, index) => {
            const hasForces = this.forcesDatasets[index];
            const baseText = animation.trialName || animation.fileName || `Animation ${index + 1}`;
            return {
              text: hasForces ? `${baseText} (Forces loaded)` : baseText,
              value: index
            };
          });
        },
  
        // Plotting computed properties
        plotTypes() {
          return [
            { label: 'Marker Positions', value: 'marker_position' },
            { label: 'Force Magnitudes', value: 'force_magnitude' },
            { label: 'Force Components', value: 'force_components' },
            { label: 'Marker Distances', value: 'marker_distance' },
            { label: 'Joint Angles', value: 'joint_angles' },
            { label: 'Pelvis Translations', value: 'pelvis_translations' }
          ];
        },
  
        availableVariables() {
          if (!this.selectedPlotType) return [];
  
          switch (this.selectedPlotType) {
            case 'marker_position':
              return [
                { label: 'X Position', value: 'x' },
                { label: 'Y Position', value: 'y' },
                { label: 'Z Position', value: 'z' }
              ];
            case 'force_magnitude':
              return [
                { label: 'Left Foot Force', value: 'left_magnitude' },
                { label: 'Right Foot Force', value: 'right_magnitude' },
                { label: 'Total Force', value: 'total_magnitude' }
              ];
            case 'force_components':
              return [
                { label: 'Left Fx', value: 'left_fx' },
                { label: 'Left Fy', value: 'left_fy' },
                { label: 'Left Fz', value: 'left_fz' },
                { label: 'Right Fx', value: 'right_fx' },
                { label: 'Right Fy', value: 'right_fy' },
                { label: 'Right Fz', value: 'right_fz' }
              ];
            case 'marker_distance':
              return [
                { label: 'Distance', value: 'distance' }
              ];
            case 'joint_angles':
              return this.getAvailableJointAngles();
            case 'pelvis_translations':
              return [
                { label: 'Pelvis TX', value: 'pelvis_tx' },
                { label: 'Pelvis TY', value: 'pelvis_ty' },
                { label: 'Pelvis TZ', value: 'pelvis_tz' }
              ];
            default:
              return [];
          }
        },
  
        availableMarkers() {
          const animation = this.animations[this.selectedPlotAnimation];
          const markersData = this.markersDatasets[this.selectedPlotAnimation];
  
          if (markersData && markersData.markers) {
            return markersData.markers.map(marker => ({
              label: marker,
              value: marker
            }));
          }
  
          return [];
        },
  
        maxTime() {
          const animation = this.animations[this.selectedPlotAnimation];
          if (animation && animation.data && animation.data.time) {
            return Math.max(...animation.data.time);
          }
          return 10;
        },
        showFirefoxWarning() {
          if (typeof navigator === 'undefined') return false;
          const ua = navigator.userAgent || '';
          return /firefox|fxios/i.test(ua);
        }
      },
    async   mounted() {
        console.log('Session component mounted');
        console.log('Current route:', this.$route.path);
        console.log('Query params:', this.$route.query);

        this.isHeadlessMode = this.$route.query.headless === 'true';
        // Enable by default for CLI automation; opt out with ?headless_fast=false
        this.isHeadlessFastMode = this.isHeadlessMode && this.$route.query.headless_fast !== 'false';
  
        // Load settings from localStorage first
        if (!this.isHeadlessMode) {
          this.loadSettings();
        } else {
          console.log('[Headless] Skipping localStorage settings load');
        }

        if (this.isHeadlessFastMode) {
          this.applyHeadlessPerformanceDefaults();
        }
  
        // Initialize displayColors from THREE.Color objects
        this.initializeDisplayColors();
  
        // Expose component instance globally for headless operation
        window.sessionComponent = this;
  
        // Expose debug functions globally for manual debugging
        window.setBackgroundWhite = () => { this.backgroundColor = '#FFFFFF'; this.updateBackgroundColor(); };
        window.setBackgroundBlack = () => { this.backgroundColor = '#000000'; this.updateBackgroundColor(); };
        window.clearSettings = () => { localStorage.removeItem('opencapVisualizerSettings'); console.log('Cleared localStorage settings'); };
        window.toggleFog = () => {
          if (this.scene.fog) {
            this.scene.fog = null;
            console.log('Fog disabled');
          } else {
            this.scene.fog = new THREE.FogExp2(this.backgroundColor, 0.025);
            console.log('Fog enabled');
          }
          this.renderer.render(this.scene, this.camera);
        };
        window.alignCameraWithCapture = (behindPlane = true, distance = null) => { this.alignCameraWithCapture(behindPlane, distance); };
        console.log('🔧 Debug functions available: window.setBackgroundWhite(), window.setBackgroundBlack(), window.clearSettings(), window.toggleFog(), window.alignCameraWithCapture(behindPlane=true, distance=null)');
  
        // Add global click handler to help with UI debugging
        document.addEventListener('click', this.handleGlobalClick, true);
  
        // Handle black and black_background parameters
        if (this.$route.query.black === 'true') {
            console.log('Setting black background AND hiding ground due to black=true');
            this.backgroundColor = '#000000';
            this.showGround = false; // Only hide ground for black=true
        } else if (this.$route.query.black_background === 'true') {
            console.log('Setting black background ONLY due to black_background=true');
            this.backgroundColor = '#000000';
            // Leave this.showGround as loaded from settings or default
        }
        // Handle ground visibility and color for embed
        if (this.$route.query.noground === 'true') {
            this.showGround = false;
        } else if (this.$route.query.ground === 'black') {
            this.showGround = true;
            this.groundColor = '#000000';
        }
        // Optional horizontal mirror for primary view via URL (?mirror=true)
        if (this.$route.query.mirror === 'true') {
            this.$set(this.panelMirrored, 0, true);
        }
  
        // Add keyboard event listeners
        window.addEventListener('keydown', this.handleKeyDown);
  
        // Initialize the scene first (after DOM is ready)
        this.sceneInitializing = true;
        this.$nextTick(() => {
        this.initScene(); // initScene will now call applyLoadedSceneSettings
        });

        // Auto-connect: start probing for a local live-stream server
        if (!this.isHeadlessMode && this.liveAutoConnect) {
          this.scheduleLiveProbe(1500);
        }
  
        // Check for shared visualization first
        if (this.$route.query.share || this.$route.query.shareId) {
            console.log('Found shared visualization in URL');
            this.loadingSharedSession = true;
            try {
                let shareData;
                if (this.$route.query.shareId) {
                    // Load from cloud storage using shareId
                    shareData = await this.loadShareData(this.$route.query.shareId);
                } else {
                    // Load from compressed URL data
                    shareData = decompressShareData(this.$route.query.share);
                }
  
                // Load shared visualization instead of default samples
                setTimeout(() => {
                    this.loadSharedVisualization(shareData);
                }, 100);
                return; // Skip normal loading
            } catch (error) {
                console.error('Failed to load shared visualization:', error);
                this.$toasted.error('Invalid or expired share URL');
                this.loadingSharedSession = false;
            }
        }
  
        // Determine if we need to load samples and which set
        let sampleSetToLoad = null;
        if (this.$route.query.sample_set && ['squat', 'walk', 'STS', 'rmasb', 'walk_ts'].includes(this.$route.query.sample_set)) {
            sampleSetToLoad = this.$route.query.sample_set;
            console.log(`Query parameter found, loading sample set: ${sampleSetToLoad}`);
        } else if (this.$route.query.load_samples === 'true') {
            sampleSetToLoad = 'STS'; // Default set for the generic query
            console.log('Generic load_samples query found, loading default set: STS');
        } else if (this.$route.path === '/samples' || this.$route.path === '/samples/') {
            sampleSetToLoad = 'STS'; // Default set for the /samples route
            console.log('/samples route found, loading default set: STS');
        }
  
        if (sampleSetToLoad) {
            console.log(`Loading sample set: ${sampleSetToLoad}`);
            // Check for subjects filter from URL (e.g., subjects=mocap,mono)
            const subjectsFilter = this.$route.query.subjects || null;
            if (subjectsFilter) {
                console.log(`Subjects filter from URL: ${subjectsFilter}`);
            }
            // Check for video parameter from URL (e.g., video=true)
            const loadVideo = this.$route.query.video === 'true';
            if (loadVideo) {
                console.log('Video loading enabled from URL parameter');
            }
            // Add a small delay to ensure scene is fully initialized
            setTimeout(() => {
                this.loadSampleFiles(sampleSetToLoad, subjectsFilter, loadVideo);
            }, 100);
        }
  
        // Add message listener for iframe communication
        window.addEventListener('message', this.handleIframeMessage);
    },
    beforeDestroy() {
      // Clean up video URL
      if (this.videoUrl) {
        URL.revokeObjectURL(this.videoUrl);
      }
      this.disposeVideoPlane();
      this.disposeLiveTargetMesh();
      this.disposeLiveCaptureCamera();
      this.clearLiveCameraPreview();

      if (this.resizeObserver) {
        this.resizeObserver.unobserve(this.$refs.mocap)
      }
  
      // Remove global click handler
      document.removeEventListener('click', this.handleGlobalClick, true);
  
      // Clear all debounce timers
      Object.values(this.offsetUpdateTimers).forEach(timer => clearTimeout(timer));
              // Marker timer cleanup removed
      Object.values(this.objectUpdateTimers).forEach(timer => clearTimeout(timer));

      if (this.liveAutoConnectTimer) {
        clearTimeout(this.liveAutoConnectTimer);
        this.liveAutoConnectTimer = null;
      }

      if (this.liveTrialScoresTimer) {
        clearTimeout(this.liveTrialScoresTimer);
        this.liveTrialScoresTimer = null;
      }
  
      // Clean up sprites
      Object.values(this.textSprites).forEach(sprite => {
          if (sprite.material.map) sprite.material.map.dispose();
          if (sprite.material) sprite.material.dispose();
      });
  
      // Clean up marker labels
      Object.values(this.markerLabels).forEach(label => {
          if (label.material.map) label.material.map.dispose();
          if (label.material) label.material.dispose();
      });
  
      // Remove marker click event listener
      if (this.renderer && this.renderer.domElement && this.handleMarkerClick) {
          this.renderer.domElement.removeEventListener('click', this.handleMarkerClick);
      }

      // Clean up split-view resources
      this._detachSplitPointerHandlers();
      this._disposeMirrorBlitResources();
      for (const ctrls of (this.auxControls || [])) {
        try { ctrls.dispose(); } catch (e) { /* ignore */ }
      }
      this.auxControls = [];
      this.auxCameras = [];
  
      // Clean up marker spheres
      this.clearMarkerSpheres();
  
      // Remove message listener
      window.removeEventListener('message', this.handleIframeMessage);
  
      // Remove keyboard event listener
      window.removeEventListener('keydown', this.handleKeyDown);
  
      // Clean up force arrows
      this.clearForceArrows();
    },
    watch: {
      activeSubject: {
        handler() {
          this.$nextTick(() => this.drawProjectedSkeleton());
        },
        deep: false
      },
      smplSequences: {
        handler(newValue) {
          if (this.activeSubject && this.activeSubject.type === 'smpl') {
            const exists = Array.isArray(newValue) && newValue.some(seq => seq.id === this.activeSubject.id);
            if (!exists) {
              if (newValue && newValue.length > 0) {
                this.setActiveSubject('smpl', newValue[newValue.length - 1].id);
              } else {
                this.activeSubject = null;
                this.clearProjectionCanvas();
              }
            }
          } else if (Array.isArray(newValue) && newValue.length > 0) {
            this.setActiveSubject('smpl', newValue[newValue.length - 1].id);
          }
        },
        deep: false
      },
      videoOverlayMode(val) {
        this.saveSettings();
        if (!this.videoFile) {
          this.clearProjectionCanvas();
          return;
        }
        if (val) {
          this.$nextTick(() => this.drawProjectedSkeleton());
        } else {
          this.clearProjectionCanvas();
        }
      },
      videoOverlayOpacity() {
        this.saveSettings();
        if (this.videoOverlayMode && this.videoFile) {
          this.drawProjectedSkeleton();
        }
      },
      videoFile(newFile) {
        if (!newFile) {
          this.clearProjectionCanvas();
          this.disposeVideoPlane();
        } else if (this.videoOverlayMode) {
          this.$nextTick(() => this.drawProjectedSkeleton());
        }
        if (newFile && this.videoPlaneSettings.visible) {
          this.$nextTick(() => this.ensureVideoPlane());
        }
      },
      syncMode() {
        this.saveSettings();
        this.$nextTick(() => this.applySyncMode());
      },
      syncReferenceFrame(newValue) {
        const clamped = Math.max(0, Math.min(this.maxFrameIndex, Math.round(newValue)));
        if (clamped !== newValue) {
          this.syncReferenceFrame = clamped;
          return;
        }
        this.saveSettings();
        if (this.syncMode === 'frame') {
          this.$nextTick(() => this.applySyncMode());
        }
      },
      frames() {
        if (this.syncMode === 'frame') {
          const max = this.maxFrameIndex;
          if (this.syncReferenceFrame > max) {
            this.syncReferenceFrame = max;
          }
        }
      },
      'videoPlaneSettings.visible'(val) {
        this.saveSettings();
        if (!val) {
          this.disposeVideoPlane();
          return;
        }
        if (this.videoFile) {
          this.$nextTick(() => this.ensureVideoPlane());
        }
      },
      'videoPlaneSettings.followCamera'() {
        this.saveSettings();
        this.updateVideoPlaneTransform();
      },
      'videoPlaneSettings.distance'(newVal, oldVal) {
        this.saveSettings();
        if (!this.suppressVideoPlaneDistanceWatcher && newVal !== oldVal) {
          this.videoPlaneDistanceLockedByUser = true;
        }
        this.updateVideoPlaneGeometry();
        this.updateVideoPlaneTransform();
      },
      'videoPlaneSettings.width'(newVal, oldVal) {
        this.saveSettings();
        if (!this.suppressVideoPlaneWidthWatcher && newVal !== oldVal) {
          this.videoPlaneWidthLockedByUser = true;
        }
        this.updateVideoPlaneGeometry();
        this.updateVideoPlaneTransform();
      },
      'videoPlaneSettings.opacity'() {
        this.saveSettings();
        this.updateVideoPlaneMaterial();
      },
      trial() {
        if (this.trial) {
          this.$nextTick(() => {
            this.attachMocapResizeObserver();
            this.onResize();
          });
        } else if (this.$refs.mocap) {
          this.resizeObserver?.unobserve(this.$refs.mocap);
        }
      },
      animations: {
        handler(newAnimations) {
          // Update text sprites for all animations when any property changes
          newAnimations.forEach((animation, index) => {
            this.updateTextSprite(index);
          });
        },
        deep: true
      },
      'animations.length'(newLength) {
        if (newLength === 0 || this.followAnimationIndex >= newLength) {
          this.followAnimationIndex = 0;
          this.followSmoothedLookAt = null;
        }
      },
      osimFile: {
        handler(newVal) {
          if (newVal && this.motFile && !this.converting) {
            this.convertAndLoadOpenSimFiles();
          }
        }
      },
      motFile: {
        handler(newVal) {
          if (newVal && this.osimFile && !this.converting) {
            this.convertAndLoadOpenSimFiles();
          }
        }
      },
      showMarkers: {
        handler(newVal) {
          // Update marker visibility
          this.markerSpheres.forEach(sphere => {
            sphere.visible = newVal;
          });
  
          // Re-render the scene
          if (this.renderer && this.scene && this.camera) {
            this.renderer.render(this.scene, this.camera);
          }
        }
      },
      playSpeed(newSpeed) {
        // Update video playback rate to match animation speed
        if (this.$refs.videoPreview && this.videoFile) {
          const videoElement = this.$refs.videoPreview;
          if (videoElement && typeof videoElement.playbackRate !== 'undefined') {
            videoElement.playbackRate = newSpeed;
            console.log(`Video playback rate updated to: ${newSpeed}x`);
          }
        }
        
        // Send playback speed updates to parent window if running in an iframe
        if (window.parent && window.parent !== window) {
          try {
            window.parent.postMessage({ type: 'playSpeedChanged', speed: newSpeed }, '*');
          } catch (error) {
            console.error('Error sending playSpeed message to parent:', error);
          }
        }
      },
      $route(to) {
        console.log('Route changed to:', to.path);
  
        // Handle black and black_background parameters
        if (to.query.black === 'true') {
            console.log('Setting black background AND hiding ground due to black=true');
            this.backgroundColor = '#000000';
            this.showGround = false; // Hide ground for black=true
            // Apply settings immediately if scene exists
            if (this.scene) {
                this.scene.background = new THREE.Color(this.backgroundColor);
                if (this.groundMesh) {
                    this.groundMesh.visible = false;
                }
                this.renderer.render(this.scene, this.camera);
            }
        } else if (to.query.black_background === 'true') {
            console.log('Setting black background ONLY due to black_background=true');
            this.backgroundColor = '#000000';
            // Apply settings immediately if scene exists
            if (this.scene) {
                this.scene.background = new THREE.Color(this.backgroundColor);
                // Do NOT change ground visibility here
                this.renderer.render(this.scene, this.camera);
            }
        }
        // Handle ground visibility and color for embed
        if (to.query.noground === 'true') {
            this.showGround = false;
            if (this.scene && this.groundMesh) {
                this.groundMesh.visible = false;
                this.renderer.render(this.scene, this.camera);
            }
        } else if (to.query.ground === 'black') {
            this.showGround = true;
            this.groundColor = '#000000';
            if (this.scene && this.groundMesh) {
                this.groundMesh.visible = true;
                this.updateGroundColor('#000000');
                this.renderer.render(this.scene, this.camera);
            }
        }

        if (to.path === '/samples' || to.path === '/samples/') {
          console.log('Loading sample files from route watcher');
          // Get subjects filter from URL if provided
          const subjectsFilter = to.query.subjects || null;
          // Get sample set from URL if provided
          const sampleSet = to.query.sample_set || 'STS';
          // Check for video parameter from URL (e.g., video=true)
          const loadVideo = to.query.video === 'true';
          // Add a small delay to ensure scene is ready
          setTimeout(() => {
            this.loadSampleFiles(sampleSet, subjectsFilter, loadVideo);
          }, 100);
        }
      },
      shareSettings: {
        async handler() {
          if (this.showShareDialog) {
            await this.generateShareUrl();
          }
        },
        deep: true
      },
      colors: {
        handler() {
          // Update display colors when THREE.js colors change
          this.displayColors = this.colors.map(color => {
            if (color && typeof color.getHexString === 'function') {
              return '#' + color.getHexString();
            } else if (typeof color === 'string') {
              return color;
            }
            return '#FFFFFF'; // Default fallback
          });
        },
        deep: true
      },
      showForces: {
        handler(newVal) {
          // Toggle force arrow visibility
          this.forceArrows.forEach(platformGroup => {
            platformGroup.visible = newVal;
          });
  
          // Re-render the scene
          if (this.renderer && this.scene && this.camera) {
            this.renderer.render(this.scene, this.camera);
          }
        }
      }
  },
  methods: {
  showToast(type, message, options) {
    // Suppress notifications when embedded (e.g., in an iframe)
    if (this.$route && this.$route.query && this.$route.query.embed === 'true') {
      return;
    }
    if (!this.$toasted || typeof this.$toasted[type] !== 'function') {
      return;
    }
    this.$toasted[type](message, options);
  },

  applyHeadlessPerformanceDefaults() {
      this.enableShadows = false;
      this.useGroundTexture = false;
      this.useCheckerboard = false;
      this.videoOverlayMode = false;
      this.showPlottingDialog = false;
      this.plotUpdatesEnabled = false;
      this.showAxes = false;
      this.showCameraControls = false;
    },

    openGitHubRepo() {
      this.showGitHubDialog = true;
    },
    openGitHubRepository() {
      window.open('https://github.com/Seeeeeyo/opencap-visualizer', '_blank');
    },
    openGitHubIssues() {
      window.open('https://github.com/Seeeeeyo/opencap-visualizer/issues', '_blank');
    },

    openLiveStreamInfoDialog() {
      this.showLiveStreamInfoDialog = true;
    },

    openLiveStreamCodeLink() {
      window.open('https://github.com/Seeeeeyo/opencap-visualizer/blob/main/live_stream_from_json.py', '_blank');
    },

    // Animation details toggle methods
    toggleAnimationDetails(index) {
      this.$set(this.animationDetailsExpanded, index, !this.getAnimationDetailsExpanded(index));
    },
    getAnimationDetailsExpanded(index) {
      return this.animationDetailsExpanded[index] !== false; // Default to true (expanded)
    },
    // SMPL details toggle methods
    toggleSmplDetails(id) {
      this.$set(this.smplDetailsExpanded, id, !this.getSmplDetailsExpanded(id));
    },
    getSmplDetailsExpanded(id) {
      return this.smplDetailsExpanded[id] !== false; // Default to true (expanded)
    },

    toggleCameraControls() {
      this.showCameraControls = !this.showCameraControls;
      console.log('Toggled camera controls visibility:', this.showCameraControls);
    },
  
    // Sample selection methods
    selectSampleSet(sampleSetId) {
      console.log('Selected sample set:', sampleSetId);
      this.showSampleSelectionDialog = false;
      // Always load video when selecting from UI dialog
      this.loadSampleFiles(sampleSetId, null, true);
    },
  
    getSampleIcon(sampleSetId) {
      const iconMap = {
        'STS': 'mdi-chair-rolling',
        'squat': 'mdi-human-handsdown',
        'walk': 'mdi-walk',
        'rmasb': 'mdi-run-fast',
        'walk_ts': 'mdi-walk'
      };
      return iconMap[sampleSetId] || 'mdi-play-circle';
    },
  
    // Share functionality methods
    async loadTrial() {
      console.log('loadTrial started')
        this.time = "0.000"
  
        if (!this.trialLoading) {
          this.frame = 0
          this.trial = null
          this.synced = false
          this.trialLoading = true
  
          try {
            // Load first JSON file
            console.log('Attempting to load JSON files')
            const res1 = await axiosInstance.get('/test.json')
            console.log('First JSON file loaded')
  
            // Try to load second JSON file if it exists
            let res2 = null
            try {
                res2 = await axiosInstance.get('/test2.json')
                console.log('Second JSON file loaded')
            } catch (error) {
                console.log('No second JSON file found, continuing with single animation')
            }
  
            this.trial = { results: [] }
            this.frames = res1.data.time // Use first animation's time
            this.animations = [
                {
                    data: res1.data,
                    offset: new THREE.Vector3(0, 0, 0),
                    rotation: new THREE.Euler(0, 0, 0, 'XYZ'),
                    fileName: 'test.json',
                    trialName: 'Subject 1',
                    calculatedFps: 0, // Add this line
                    visible: true, // Default to visible
                    playable: true // Default to playable
                }
            ]
  
            // Initialize alpha values
            this.initializeAlphaValue(0);
  
            // Add second animation if available
            if (res2 && res2.data) {
                this.animations.push({
                    data: res2.data,
                    offset: new THREE.Vector3(0, 0, -1),
                    rotation: new THREE.Euler(0, 0, 0, 'XYZ'),
                    fileName: 'test2.json',
                    trialName: 'Subject 2',
                    calculatedFps: 0, // Add this line
                    visible: true, // Default to visible
                    playable: true // Default to playable
                });
                this.initializeAlphaValue(1);
            }
  
            // Ensure all color arrays are synchronized
            this.ensureColorArraysSync();
  
            // Calculate and set frame rate from the JSON file's time data
            this.frameRate = this.calculateFrameRate(res1.data.time);
            // Store FPS for the first animation
            this.animations[0].calculatedFps = this.frameRate;
            // Calculate and store FPS for the second animation if it exists
            if (this.animations.length > 1) {
              this.animations[1].calculatedFps = this.calculateFrameRate(this.animations[1].data.time);
            }
  
              this.$nextTick(() => {
                try {
                  console.log('Setting up 3D scene')
                  // while (this.$refs.mocap.lastChild) { // Keep this if needed for clearing, or remove if initScene handles it
                  //   this.$refs.mocap.removeChild(this.$refs.mocap.lastChild)
                  // }
  
                  // Load geometries for each animation
                  this.animations.forEach((animation, index) => {
                      for (let body in animation.data.bodies) {
                          let bd = animation.data.bodies[body]
                    bd.attachedGeometries.forEach((geom) => {
                      this.loadGeometryWithFallback(geom, animation.modelFolderName, (root) => {
                        root.castShadow = false;
                        root.receiveShadow = false;
  
                                  // Apply color to all meshes in the geometry
                                  root.traverse((child) => {
                          if (child instanceof THREE.Mesh) {
                            child.castShadow = false;
                                          child.material = new THREE.MeshPhongMaterial({
                                              color: this.colors[index],
                                              transparent: false, // Default to opaque
                                              opacity: 1.0 // Default to fully opaque
                                          });
                                      }
                                  });
  
                                  // Store with unique key for each animation
                                  const meshKey = `anim${index}_${body}${geom}`;
                                  this.meshes[meshKey] = root;
                                  this.meshes[meshKey].scale.set(bd.scaleFactors[0], bd.scaleFactors[1], bd.scaleFactors[2]);
  
                                  // Apply initial offset
                                  root.position.add(animation.offset);
  
                        this.scene.add(root);
                              }, (error) => {
                                console.error('Error loading geometry with fallback:', error);
                              });
                          });
                  }
                  });
  
                  // Create text sprites for each animation
                  this.animations.forEach((animation, index) => {
                      const canvas = document.createElement('canvas');
                      const context = canvas.getContext('2d');
                      canvas.width = 256;
                      canvas.height = 64;
  
                      // Set text style
                      context.font = 'bold 40px Arial';
                      context.textAlign = 'center';
                      context.fillStyle = this.formatColor(this.colors[index]);
  
                      // Draw text
                      context.fillText(animation.trialName, canvas.width/2, canvas.height/2);
  
                      // Create sprite
                      const texture = new THREE.CanvasTexture(canvas);
                      const spriteMaterial = new THREE.SpriteMaterial({
                          map: texture,
                          transparent: true,
                          opacity: 0.4
                      });
  
                      const sprite = new THREE.Sprite(spriteMaterial);
                      sprite.scale.set(1, 0.25, 1); // Adjust size
  
                      // Position sprite above model
                      sprite.position.copy(animation.offset);
                      sprite.position.y += 2; // Position above the model
  
                      this.textSprites[`text_${index}`] = sprite;
                      this.scene.add(sprite);
                  });
  
                } finally {
                  this.trialLoading = false
                }
  
                this.onResize()
  
                function delay(time) {
                  return new Promise(resolve => setTimeout(resolve, time));
                }
  
                let timeout = 2000
                if (navigator.connection) {
                  timeout = Math.trunc(10000 / navigator.connection.downlink)
                }
  
                delay(timeout).then(() => {
                  this.togglePlay(true)
                });
              })
          } catch (error) {
          console.error('Error loading trial:', error)
            this.trialLoading = false
          }
        }
      },
      attachMocapResizeObserver() {
        const container = this.$refs.mocap;
        if (!container) return;

        if (!this.resizeObserver) {
          this.resizeObserver = new ResizeObserver(() => this.onResize());
        }

        try {
          this.resizeObserver.observe(container);
        } catch (e) {
          // Already observing this element.
        }
      },

      onResize() {
        const container = this.$refs.mocap
        if (container && this.renderer) {
          const width = container.clientWidth;
          const height = container.clientHeight;
          if (width > 0 && height > 0) {
            this.renderer.setPixelRatio(this.isHeadlessFastMode ? 1 : (window.devicePixelRatio || 1))
            this.renderer.setSize(width, height)
          }
        }
  
        if (this.renderer && this.camera) {
          const canvas = this.renderer.domElement;
          const aspectWidth = canvas.clientWidth || container?.clientWidth || 1;
          const aspectHeight = canvas.clientHeight || container?.clientHeight || 1;
          if (aspectWidth > 0 && aspectHeight > 0) {
            const regions = this._getSplitRegions
              ? this._getSplitRegions()
              : [{ x: 0, y: 0, w: 1, h: 1 }];
            const updateCam = (cam, region) => {
              if (!cam || !cam.isPerspectiveCamera) return;
              const w = Math.max(1, Math.floor(region.w * aspectWidth));
              const h = Math.max(1, Math.floor(region.h * aspectHeight));
              cam.aspect = w / h;
              cam.updateProjectionMatrix();
            };
            // Primary camera always corresponds to panel 0.
            updateCam(this.camera, regions[0]);
            for (let i = 1; i < regions.length; i++) {
              updateCam(this.auxCameras[i - 1], regions[i]);
            }
          }
        }
    },
    initScene(retryCount = 0) {
        // console.log('initScene called', retryCount > 0 ? `(retry ${retryCount})` : '');
        
        // Set the flag if not already set (allow external setting)
        if (retryCount === 0 && !this.sceneInitializing) {
          this.sceneInitializing = true;
        }
        
        // Check if scene already exists
        if (this.scene) {
          console.log('Scene already exists, skipping initialization');
          this.sceneInitializing = false;
          return;
        }
        
        // Check if component is mounted and DOM is ready
        const domReady = document.readyState === 'complete' || document.readyState === 'interactive';
        if (!this.$el || !domReady) {
          // console.log('Component not mounted or DOM not ready, retrying...');
          if (retryCount < 10) {
            this.$nextTick(() => {
              this.initScene(retryCount + 1);
            });
          } else {
            console.error('Failed to initialize scene after 10 retries - component not mounted');
            this.sceneInitializing = false;
          }
          return;
        }
        
        const container = this.$refs.mocap;
        if (!container) {
          console.error('Container not found in initScene');
          console.log('Available refs:', Object.keys(this.$refs));
          console.log('DOM ready?', document.readyState);
          console.log('Component mounted?', !!this.$el);
          console.log('Trial:', !!this.trial);
          console.log('Animations:', this.animations.length);
          console.log('MarkerSpheres:', this.markerSpheres.length);
          console.log('TrialLoading:', this.trialLoading);
          console.log('Converting:', this.converting);
  
          // Always retry in the next tick if container is not found (max 10 retries)
          if (retryCount < 10) {
            // console.log('Retrying initScene in next tick...');
            this.$nextTick(() => {
              this.initScene(retryCount + 1);
            });
          } else {
            console.error('Failed to initialize scene after 10 retries');
            this.sceneInitializing = false;
          }
          return;
        }
  
        let ratio = container.clientWidth / container.clientHeight;
        this.camera = new THREE.PerspectiveCamera(35, ratio, 0.1, 125);
        this.camera.position.x = 3.33;
        this.camera.position.z = -2.30;
        this.camera.position.y = 3.5;
        this.camera.lookAt(0, 1, 0);
  
        this.scene = new THREE.Scene();
        // console.log('Scene and camera initialized');
  
        // Re-add existing SMPL meshes if reinitializing the scene
        if (this.smplSequences.length > 0) {
          this.smplSequences.forEach(sequence => {
            if (sequence.mesh && !this.scene.children.includes(sequence.mesh)) {
              sequence.mesh.visible = sequence.visible;
              this.scene.add(sequence.mesh);
            }
            if (sequence.skeleton && !this.scene.children.includes(sequence.skeleton)) {
              sequence.skeleton.visible = sequence.visible && sequence.showSkeleton;
              this.scene.add(sequence.skeleton);
            }
          });
        }
  
        // Create group for axes objects
        this.axesGroup = new THREE.Group();
        // Add thick coordinate axes
        const axesSize = 0.25; // Size of the axes lines
        const lineThickness = 3; // Thickness of the lines
        const resolution = new THREE.Vector2(container.clientWidth, container.clientHeight);
  
        // X Axis (Red)
        const pointsX = [0, 0.01, 0, axesSize, 0.01, 0]; // Added small Y offset
        const geometryX = new LineGeometry();
        geometryX.setPositions(pointsX);
        const materialX = new LineMaterial({
            color: 0xff0000, // Red
            linewidth: lineThickness,
            resolution: resolution,
            dashed: false,
        });
        const lineX = new Line2(geometryX, materialX);
        this.axesGroup.add(lineX);
  
        // Y Axis (Green)
        const pointsY = [0, 0.01, 0, 0, axesSize, 0];
        const geometryY = new LineGeometry();
        geometryY.setPositions(pointsY);
        const materialY = new LineMaterial({
            color: 0x00ff00, // Green
            linewidth: lineThickness,
            resolution: resolution,
            dashed: false,
        });
        const lineY = new Line2(geometryY, materialY);
        this.axesGroup.add(lineY);
  
        // Z Axis (Blue)
        const pointsZ = [0, 0.01, 0, 0, 0.01, axesSize]; // Added small Y offset
        const geometryZ = new LineGeometry();
        geometryZ.setPositions(pointsZ);
        const materialZ = new LineMaterial({
            color: 0x0000ff, // Blue
            linewidth: lineThickness,
            resolution: resolution,
            dashed: false,
        });
        const lineZ = new Line2(geometryZ, materialZ);
        this.axesGroup.add(lineZ);
  
        // Helper function to create axis labels
        const createAxisLabel = (text, color, position) => {
            const canvas = document.createElement('canvas');
            const context = canvas.getContext('2d');
            const fontSize = 24; // Reduced font size
            context.font = `Bold ${fontSize}px Arial`;
            const textWidth = context.measureText(text).width;
  
            // Adjust canvas size dynamically based on text width
            canvas.width = textWidth + 10; // Add some padding
            canvas.height = fontSize + 10; // Add some padding
  
            // Re-apply font settings after resizing
            context.font = `Bold ${fontSize}px Arial`;
            context.fillStyle = color;
            context.textAlign = 'center';
            context.textBaseline = 'middle';
            context.fillText(text, canvas.width / 2, canvas.height / 2);
  
            const texture = new THREE.CanvasTexture(canvas);
            const material = new THREE.SpriteMaterial({ map: texture, transparent: true });
            const sprite = new THREE.Sprite(material);
  
            // Scale the sprite - adjust as needed for visibility
            const scale = 0.15;
            sprite.scale.set(scale * (canvas.width / canvas.height), scale, scale);
  
            sprite.position.copy(position);
            this.axesGroup.add(sprite);
        };
  
        // Position labels slightly offset from the axis ends
        const labelOffset = 0.05; // Adjust offset as needed
        const labelYOffset = 0.01; // Match the line offset
        const labelGroundClearance = 0.02; // Extra offset for labels above ground
  
        createAxisLabel('X', '#ff0000', new THREE.Vector3(axesSize + labelOffset, labelYOffset + labelGroundClearance, 0));
        createAxisLabel('Y', '#00ff00', new THREE.Vector3(0, axesSize + labelYOffset + labelOffset, 0)); // Adjusted Y position for label
        createAxisLabel('Z', '#0000ff', new THREE.Vector3(0, labelYOffset + labelGroundClearance, axesSize + labelOffset));
  
        // Add the axes group to the scene
        this.scene.add(this.axesGroup);
        // Set initial visibility
        this.axesGroup.visible = this.showAxes;
  
        // Set background color from current setting
        // console.log(`[initScene] Setting background color to: ${this.backgroundColor}`);
        this.scene.background = new THREE.Color(this.backgroundColor);
  
        // If a previous scene had split view enabled, clean up its controls/listeners
        // before we create the new renderer (the old aux controls are bound to the
        // now-defunct renderer.domElement).
        const prevSplitViewCount = this.splitViewCount;
        this._detachSplitPointerHandlers();
        for (const ctrls of this.auxControls) {
          try { ctrls.dispose(); } catch (e) { /* ignore */ }
        }
        this.auxControls = [];
        this.auxCameras = [];
        this._disposeMirrorBlitResources();

        // Configure renderer with current background color and better shadows
        this.renderer = new THREE.WebGLRenderer({
          antialias: !this.isHeadlessFastMode,
          powerPreference: 'high-performance'
        });
        this.renderer.setPixelRatio(this.isHeadlessFastMode ? 1 : (window.devicePixelRatio || 1));
        this.renderer.setClearColor(this.backgroundColor);
        this.renderer.shadowMap.enabled = !this.isHeadlessFastMode;
        this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
        this.renderer.outputEncoding = THREE.sRGBEncoding;

        // Wrap renderer.render so that all existing render() calls automatically
        // handle multi-panel split view and per-panel horizontal mirroring.
        this._splitOriginalRender = this.renderer.render.bind(this.renderer);
        const componentRef = this;
        this.renderer.render = function (scene, camera) {
          if (scene && camera && (componentRef.splitViewCount > 1 || componentRef.isPanelMirrored(0))) {
            componentRef._renderSplit(scene, camera);
          } else {
            componentRef._splitOriginalRender(scene, camera);
          }
        };

        // Remember to re-enable split view after the rest of initScene runs so
        // aux cameras/controls are bound to the freshly-created renderer.
        this._reenableSplitViewCount = prevSplitViewCount > 1 ? prevSplitViewCount : 0;
        // Temporarily mark single-panel so renders during init use one camera.
        this.splitViewCount = 1;

        this.onResize();
        
        try {
          container.appendChild(this.renderer.domElement);
          // console.log('[initScene] Renderer DOM element appended successfully');
        } catch (error) {
          console.error('[initScene] Error appending renderer to container:', error);
        }
        
        if (!this.isHeadlessFastMode) {
          try {
            this.controls = new THREE_OC.OrbitControls(this.camera, this.renderer.domElement);
            // Keep the target centered at head-height but otherwise use default control behavior
            this.controls.target.set(0, 1, 0);
            this.controls.screenSpacePanning = true; // default: pan in screen space for intuitive drag
            this.controls.enableDamping = false; // default behavior (no smoothing) to match previous feel
            this.controls.minDistance = 0; // restore default zoom range
            this.controls.maxDistance = Infinity;
            this.controls.mirrorHorizontal = this.isPanelMirrored(0);
            this.controls.maxPolarAngle = Math.PI; // allow full vertical rotation (default)
            this.controls.update();
            // console.log('[initScene] Orbit controls created successfully');
          } catch (error) {
            console.error('[initScene] Error creating orbit controls:', error);
          }
        }
  
        // Create a much larger plane for "infinite" appearance
        let texture = null;
        if (!this.isHeadlessFastMode) {
          const loader = new THREE.TextureLoader();
          texture = loader.load('https://threejsfundamentals.org/threejs/resources/images/checker.png');
          texture.wrapS = THREE.RepeatWrapping;
          texture.wrapT = THREE.RepeatWrapping;
          texture.magFilter = THREE.NearestFilter;
          const checkerRepeats = Math.max(1, Math.round(this.groundSize * 0.5));
          texture.repeat.set(checkerRepeats, checkerRepeats);
        }
  
        // Store the texture reference
        this.groundTexture = texture;
  
        // Create a ground plane with fog for distance fading
        const planeGeo = new THREE.PlaneGeometry(this.groundSize, this.groundSize);
        // Always use MeshPhongMaterial - lighting mode is controlled by light intensities
        const isTransparent = this.groundOpacity < 1.0;
        const planeMat = new THREE.MeshPhongMaterial({
            map: this.useGroundTexture ? texture : null,
            side: THREE.DoubleSide,
            color: new THREE.Color(this.groundColor),
            opacity: this.groundOpacity,
            transparent: isTransparent,
            depthWrite: !isTransparent // Disable depth write for transparent ground to fix view-angle issues
        });
        const groundMesh = new THREE.Mesh(planeGeo, planeMat);
        groundMesh.rotation.x = Math.PI * -.5;
        groundMesh.position.y = this.groundPositionY;
        groundMesh.receiveShadow = !this.isHeadlessFastMode;
        this.scene.add(groundMesh);
  
        // Store the mesh reference
        this.groundMesh = groundMesh;
  
        // Add fog to create the fading effect at the edges (DISABLED for marker visibility)
        // this.scene.fog = new THREE.FogExp2(this.backgroundColor, 0.025); // Increased density from 0.01 to 0.025
  
        // Add lights based on shadow setting
        if (this.enableShadows && !this.isHeadlessFastMode) {
            this.setupShadowLights();
        } else {
            this.setupNonShadowLights();
        }
  
        // Re-enable split view if it was active before this re-initialization.
        if (this._reenableSplitViewCount && this._reenableSplitViewCount > 1) {
          const count = this._reenableSplitViewCount;
          this._reenableSplitViewCount = 0;
          this.splitViewCount = count;
          this._enableSplitView();
        }

        // Initial render
        try {
          this.renderer.render(this.scene, this.camera);
          // console.log('[initScene] Initial render completed successfully');
        } catch (error) {
          console.error('[initScene] Error during initial render:', error);
        }
  
        // Apply loaded settings after scene initialization
        // console.log('[initScene] Calling applyLoadedSceneSettings() at the end of initScene.');
        this.applyLoadedSceneSettings();
        
        // Reset initialization flag
        this.sceneInitializing = false;

        this.attachMocapResizeObserver();
        
        // console.log('[initScene] Scene initialization completed successfully:', {
        //   scene: !!this.scene,
        //   renderer: !!this.renderer,
        //   camera: !!this.camera,
        //   container: !!this.$refs.mocap
        // });
    },
    async ensureSceneReady(maxAttempts = 40) {
        if (this.scene && this.renderer && this.camera && this.$refs.mocap) {
          this.attachMocapResizeObserver();
          this.onResize();
          return true;
        }
  
        if (!this.scene) {
          if (!this.sceneInitializing) {
            this.sceneInitializing = true;
          }
          await this.$nextTick();
          if (!this.scene && this.$refs.mocap) {
            this.initScene();
          }
        }
  
        for (let attempt = 0; attempt < maxAttempts; attempt++) {
          await this.$nextTick();
          await new Promise(resolve => setTimeout(resolve, 25));
  
          if (this.scene && this.renderer && this.camera && this.$refs.mocap) {
            this.attachMocapResizeObserver();
            this.onResize();
            return true;
          }
  
          if (!this.scene && this.$refs.mocap) {
            if (!this.sceneInitializing) {
              this.sceneInitializing = true;
            }
            this.initScene();
          }
        }
  
        console.error('[ensureSceneReady] Unable to initialize scene within allotted attempts');
        return false;
    },
    clearConversionError() {
        this.conversionError = null;
        // Also make sure files are cleared when error is dismissed
        this.osimFile = null;
        this.motFile = null;
    },
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
    // Video handling methods
    updateGlobalLightIntensity(value) {
      this.globalLightIntensity = value; // Update the component's data property
      if (this.lights.hemisphere) {
        this.lights.hemisphere.intensity = 0.1 * value; // Use base intensity 0.1
      }
      this.lights.directionals.forEach(light => {
        light.intensity = 0.5 * value; // Use base intensity 0.5
      });
      // Re-render the scene with updated light intensity
      this.saveSettings(); // Save light intensity setting
      if (this.renderer) {
        this.renderer.render(this.scene, this.camera);
      }
    },
    openMeshDialog(index) {
      // Use $set to ensure reactivity when adding/modifying the property
      this.$set(this.meshDialogs, index, true);
    },
    // Add method to handle incoming messages from parent window
    handleIframeMessage(event) {
      // Optional: Check origin for security
      // const trustedOrigin = 'YOUR_PARENT_DOMAIN_HERE'; // e.g., 'http://localhost:8080'
      // if (event.origin !== trustedOrigin) {
      //   console.warn('Message received from untrusted origin:', event.origin);
      //   return;
      // }
  
      // Check if data is a command object (play/pause)
      if (typeof event.data === 'object' && event.data !== null && event.data.type) {
        if (event.data.type === 'play') {
          if (!this.playing) { // Only play if not already playing
            this.togglePlay(true);
          }
        } else if (event.data.type === 'pause') {
          if (this.playing) { // Only pause if not already paused
            this.togglePlay(false);
          }
        } else if (event.data.type === 'loadJson') {
          // Handle JSON data loading
          if (event.data.jsonData) {
            this.loadJsonData(event.data.jsonData, event.data.modelFolderName);
          }
        } else if (event.data.type === 'setPlaySpeed') {
          // Handle playback speed setting
          if (typeof event.data.speed === 'number' && isFinite(event.data.speed)) {
            // Clamp speed between 0.1 and 4.0 to match keyboard shortcut limits
            const clampedSpeed = Math.max(0.1, Math.min(4.0, event.data.speed));
            this.playSpeed = clampedSpeed;
          }
        } else if (event.data.type === 'next') {
          // Navigate to next frame (equivalent to step-forward button)
          if (this.frames && this.frames.length > 0) {
            const nextFrame = Math.min(this.frames.length - 1, this.frame + 1);
            this.playing = false; // Stop playback when manually navigating
            this.onNavigate(nextFrame);
          }
        } else if (event.data.type === 'previous') {
          // Navigate to previous frame (equivalent to step-backward button)
          if (this.frames && this.frames.length > 0) {
            const prevFrame = Math.max(0, this.frame - 1);
            this.playing = false; // Stop playback when manually navigating
            this.onNavigate(prevFrame);
          }
        }
      }
      // Check if data is a number (video time)
      else if (typeof event.data === 'number' && isFinite(event.data)) {
        const receivedTime = event.data;
  
        // Check if animation is loaded
        if (!this.trial || this.frames.length === 0) {
          return; // Cannot sync if no animation is loaded
        }
  
        // Calculate target frame (clamp within bounds)
        let targetFrame = Math.round(receivedTime * this.frameRate);
        targetFrame = Math.max(0, Math.min(targetFrame, this.frames.length - 1));
  
        // Only update if the frame is different from the current one
        if (targetFrame !== this.frame) {
          // Use onNavigate to update frame, time, and render
          this.onNavigate(targetFrame);
        }
      }
    },
    toggleLooping() {
      this.isLooping = !this.isLooping;
      // Watcher handles saving
    },
    handleKeyDown(event) {
      // Ignore keyboard events if we're in an input field
      if (event.target.tagName === 'INPUT' || event.target.tagName === 'TEXTAREA') {
        return;
      }

      if (event.shiftKey && this.handleSubjectNudge(event.code, event)) {
        return;
      }

      // Ignore if we don't have any frames loaded
      if (!this.frames || this.frames.length === 0) {
            return;
        }

      switch (event.code) {
        case 'Space': {
          // Toggle play/pause
          event.preventDefault(); // Prevent page scroll
          this.togglePlay(!this.playing);
          break;
        }
  
        case 'ArrowLeft': {
          // Previous frame
          event.preventDefault();
          this.playing = false; // Stop playback
          const prevFrame = Math.max(0, this.frame - 1);
          this.onNavigate(prevFrame);
          break;
        }
  
        case 'ArrowRight': {
          // Next frame
          event.preventDefault();
          this.playing = false; // Stop playback
          const nextFrame = Math.min(this.frames.length - 1, this.frame + 1);
          this.onNavigate(nextFrame);
          break;
        }
  
        case 'ArrowUp': {
          // Increase playback speed
          event.preventDefault();
          this.playSpeed = Math.min(4, this.playSpeed + 0.25);
          break;
        }
  
        case 'ArrowDown': {
          // Decrease playback speed
          event.preventDefault();
          this.playSpeed = Math.max(0.25, this.playSpeed - 0.25);
          break;
        }
      }
    },
    // Method to load settings from localStorage
    centerCameraOnSubject() {
      if (!this.scene || !this.camera || !this.controls) return;
  
      let targetPosition = new THREE.Vector3(0, 1, 0); // Default target near origin
      let foundSubject = false;
  
      // Priority 1: Use first animation's central body part
      if (this.animations.length > 0) {
        const firstAnim = this.animations[0];
        // Try common names for central body parts
        const centralBodyNames = ['pelvis', 'torso', 'midHip', 'hip'];
        let centralBodyKey = null;
  
        for (const name of centralBodyNames) {
            if (firstAnim.data.bodies[name]) {
                centralBodyKey = name;
                break;
            }
        }
  
        if (centralBodyKey && firstAnim.data.bodies[centralBodyKey].translation[this.frame]) {
            const bodyData = firstAnim.data.bodies[centralBodyKey];
            targetPosition.set(
                bodyData.translation[this.frame][0],
                bodyData.translation[this.frame][1],
                bodyData.translation[this.frame][2]
            );
            // Apply animation offset
            targetPosition.add(firstAnim.offset);
            foundSubject = true;
            console.log(`Centering on animation body: ${centralBodyKey}`);
        } else if (this.meshes) {
            // Fallback: Average position of first animation's meshes
            const meshKeys = this.getMeshKeysForAnimation(0);
            if (meshKeys.length > 0) {
                const center = new THREE.Vector3();
                let count = 0;
                meshKeys.forEach(key => {
                    if (this.meshes[key] && this.meshes[key].visible) {
                        center.add(this.meshes[key].position);
                        count++;
                    }
                });
                if (count > 0) {
                    targetPosition = center.divideScalar(count);
                    foundSubject = true;
                    console.log('Centering on average mesh position of first animation.');
                }
            }
        }
      }
  
      // Priority 1.5: SMPL mesh bounds (live stream or file load)
      if (!foundSubject && this.smplSequences.length > 0) {
        const smplSeq = this.smplSequences.find((seq) => seq.mesh) || this.smplSequences[0];
        if (smplSeq && smplSeq.mesh) {
          this.centerCameraOnSmplSequence(smplSeq);
          return;
        }
      }

      // Priority 2: Use markers if no animations exist
      if (!foundSubject && this.markerSpheres.length > 0) {
        // Find center of all marker positions at current frame
        const center = new THREE.Vector3();
        let count = 0;
  
        this.markerSpheres.forEach(sphere => {
          if (sphere.visible && sphere.position) {
            center.add(sphere.position);
            count++;
          }
        });
  
        if (count > 0) {
          targetPosition = center.divideScalar(count);
          foundSubject = true;
          console.log('Centering on marker cluster center.');
        }
      }
  
      // Set camera position relative to the target
      // Maintain current camera distance if possible, otherwise use default
      const offset = new THREE.Vector3();
      if (foundSubject) {
          offset.copy(this.camera.position).sub(this.controls.target);
      } else {
          // Reset to default view if no subject found
          console.log('No subject found, resetting to default view.');
          targetPosition.set(0, 1, 0);
          offset.set(3.33, 2.5, -2.30); // Corresponds to initial position relative to target (0,1,0)
      }
  
      // Keep a minimum distance to avoid being inside the model
      const minDistance = 1.0;
      if (offset.length() < minDistance) {
          offset.normalize().multiplyScalar(minDistance);
      }
  
      const newCameraPosition = new THREE.Vector3().copy(targetPosition).add(offset);
  
      // Apply the changes
      this.controls.target.copy(targetPosition);
      this.camera.position.copy(newCameraPosition);
      this.controls.update(); // Important to apply target and position changes
  
      // Render the scene
      if (this.renderer) {
          this.renderer.render(this.scene, this.camera);
      }
    },
    centerCameraOnAnimation(index) {
      if (!this.scene || !this.camera || !this.controls || !this.animations[index]) return;
  
      const animation = this.animations[index];
      const meshKeys = Object.keys(this.meshes).filter(key => key.startsWith(`anim${index}_`));
  
      if (meshKeys.length === 0) return;
  
      // Calculate combined bounding box of all meshes in the animation
      const boundingBox = new THREE.Box3();
      meshKeys.forEach(key => {
        const mesh = this.meshes[key];
        if (mesh && mesh.visible) {
          boundingBox.expandByObject(mesh);
        }
      });
  
      const center = new THREE.Vector3();
      boundingBox.getCenter(center);
  
      // Calculate optimal distance
      const size = new THREE.Vector3();
      boundingBox.getSize(size);
      const maxDim = Math.max(size.x, size.y, size.z);
      const fov = this.camera.fov * (Math.PI / 180);
      const distance = Math.abs(maxDim / Math.sin(fov / 2)) * 1.5;
  
      // Set camera position
      const direction = new THREE.Vector3(1, 1, 1).normalize();
      const position = center.clone().add(direction.multiplyScalar(distance));
  
      // Update camera and controls
      this.camera.position.copy(position);
      this.controls.target.copy(center);
      this.controls.update();
  
      // Render the scene
          this.renderer.render(this.scene, this.camera);
    },
  
    centerModelToOrigin(index) {
      if (!this.animations[index]) return;
  
      const animation = this.animations[index];
      const meshKeys = Object.keys(this.meshes).filter(key => key.startsWith(`anim${index}_`));
  
      if (meshKeys.length === 0) return;
  
      // Calculate center from current mesh positions in world space
      const boundingBox = new THREE.Box3();
      let hasMeshes = false;
      
      meshKeys.forEach(key => {
        const mesh = this.meshes[key];
        if (mesh && mesh.visible) {
          // Update matrix world to get correct position
          mesh.updateMatrixWorld(true);
          // Get bounding box in world space
          const meshBox = new THREE.Box3().setFromObject(mesh);
          boundingBox.union(meshBox);
          hasMeshes = true;
        }
      });
      
      if (!hasMeshes) return;
      
      const center = new THREE.Vector3();
      boundingBox.getCenter(center);
      
      // Calculate the offset needed to move center to origin
      const currentOffset = animation.offset.clone();
      const requiredOffset = new THREE.Vector3(-center.x, -center.y, -center.z);
      
      // Adjust the offset to account for the current mesh positions
      animation.offset.copy(requiredOffset);
      
      // Update all mesh positions
      meshKeys.forEach(key => {
        const mesh = this.meshes[key];
        if (mesh) {
          // Get the base position from data
          const bodyKey = key.split('_')[1];
          if (bodyKey && animation.data.bodies[bodyKey]) {
            const body = animation.data.bodies[bodyKey];
            if (body.translation && body.translation[this.frame]) {
              const trans = body.translation[this.frame];
              const basePosition = new THREE.Vector3(trans[0], trans[1], trans[2]);
              basePosition.add(animation.offset);
              mesh.position.copy(basePosition);
            }
          }
        }
      });
  
      if (this.renderer && this.scene && this.camera) {
        this.renderer.render(this.scene, this.camera);
      }
    },
  
    centerSmplModelToOrigin(sequenceId) {
      const sequence = this.smplSequences.find(seq => seq.id === sequenceId);
      if (!sequence || !sequence.mesh) return;
  
      // Calculate bounding box in world space
      sequence.mesh.updateMatrixWorld(true);
      const worldBoundingBox = new THREE.Box3().setFromObject(sequence.mesh);
      
      if (!worldBoundingBox || worldBoundingBox.isEmpty()) return;
  
      const center = new THREE.Vector3();
      worldBoundingBox.getCenter(center);
  
      // Calculate the offset needed to move the world center to origin
      const currentWorldPosition = sequence.mesh.position.clone();
      const requiredOffset = currentWorldPosition.clone().sub(center);
      
      // Update the offset property
      sequence.offset.copy(requiredOffset);
      
      // Update mesh position
      sequence.mesh.position.copy(requiredOffset);
      
      // Also update skeleton if it exists
      if (sequence.skeleton) {
        sequence.skeleton.position.copy(requiredOffset);
      }
  
      if (this.renderer && this.scene && this.camera) {
        this.renderer.render(this.scene, this.camera);
      }
    },
  
    resetScene() {
      console.log('Resetting scene...');
  
      // Reset camera to default position
      if (this.camera) {
        this.camera.position.set(3.33, 3.5, -2.30);
        this.camera.lookAt(0, 1, 0);
      }
  
      // Reset controls
      if (this.controls) {
        this.controls.target.set(0, 1, 0);
        this.controls.update();
      }
  
      // Force render
      if (this.renderer && this.scene && this.camera) {
        this.renderer.render(this.scene, this.camera);
      }
  
      console.log('Scene reset complete');
    },

    clearScene() {
      console.log('Clearing scene...');

      if (!this.scene) {
        console.warn('Scene not initialized, cannot clear');
        return;
      }

      // Collect objects to preserve (scene infrastructure)
      const objectsToPreserve = new Set();
      
      // Preserve ground mesh
      if (this.groundMesh) {
        objectsToPreserve.add(this.groundMesh);
      }
      
      // Preserve axes group
      if (this.axesGroup) {
        objectsToPreserve.add(this.axesGroup);
      }
      
      // Preserve lights
      if (this.lights) {
        if (this.lights.hemisphere) {
          objectsToPreserve.add(this.lights.hemisphere);
        }
        if (this.lights.directionals && Array.isArray(this.lights.directionals)) {
          this.lights.directionals.forEach(light => {
            objectsToPreserve.add(light);
            if (light.target) {
              objectsToPreserve.add(light.target);
            }
          });
        }
        if (this.lights.spotlight) {
          objectsToPreserve.add(this.lights.spotlight);
        }
        if (this.lights.ambient) {
          objectsToPreserve.add(this.lights.ambient);
        }
      }

      // Remove all meshes from animations
      Object.keys(this.meshes).forEach(key => {
        const mesh = this.meshes[key];
        if (mesh && this.scene.children.includes(mesh) && !objectsToPreserve.has(mesh)) {
          this.scene.remove(mesh);
          // Dispose geometry and materials to free memory
          if (mesh.geometry) {
            mesh.geometry.dispose();
          }
          if (Array.isArray(mesh.material)) {
            mesh.material.forEach(mat => mat.dispose && mat.dispose());
          } else if (mesh.material && mesh.material.dispose) {
            mesh.material.dispose();
          }
        }
      });

      // Remove SMPL meshes and skeletons
      this.smplSequences.forEach(sequence => {
        if (sequence.mesh && this.scene.children.includes(sequence.mesh) && !objectsToPreserve.has(sequence.mesh)) {
          this.scene.remove(sequence.mesh);
          if (sequence.mesh.geometry) {
            sequence.mesh.geometry.dispose();
          }
          if (Array.isArray(sequence.mesh.material)) {
            sequence.mesh.material.forEach(mat => mat.dispose && mat.dispose());
          } else if (sequence.mesh.material && sequence.mesh.material.dispose) {
            sequence.mesh.material.dispose();
          }
        }
        if (sequence.skeleton && this.scene.children.includes(sequence.skeleton) && !objectsToPreserve.has(sequence.skeleton)) {
          this.scene.remove(sequence.skeleton);
          if (sequence.skeleton.geometry) {
            sequence.skeleton.geometry.dispose();
          }
          if (sequence.skeleton.material && sequence.skeleton.material.dispose) {
            sequence.skeleton.material.dispose();
          }
        }
      });

      // Remove MHR meshes
      this.mhrSequences.forEach((sequence) => {
        disposeMhrSequence(sequence, this.scene);
      });
      this.mhrSequences = [];
      this.liveMhrIndices = {};
      this.disposeLiveTargetMesh();
      this.disposeLiveCaptureCamera();

      // Remove measurement line
      if (this.measurementLine && this.scene.children.includes(this.measurementLine) && !objectsToPreserve.has(this.measurementLine)) {
        this.scene.remove(this.measurementLine);
        if (this.measurementLine.geometry) {
          this.measurementLine.geometry.dispose();
        }
        if (this.measurementLine.material && this.measurementLine.material.dispose) {
          this.measurementLine.material.dispose();
        }
        this.measurementLine = null;
      }

      // Remove force arrows
      if (this.forceArrows && Array.isArray(this.forceArrows)) {
        this.forceArrows.forEach(arrowGroup => {
          if (arrowGroup && this.scene.children.includes(arrowGroup) && !objectsToPreserve.has(arrowGroup)) {
            this.scene.remove(arrowGroup);
            if (arrowGroup.geometry) {
              arrowGroup.geometry.dispose();
            }
            if (arrowGroup.material && arrowGroup.material.dispose) {
              arrowGroup.material.dispose();
            }
          }
        });
      }

      // Remove video plane and dispose video resources
      if (this.videoPlane) {
        if (this.scene.children.includes(this.videoPlane) && !objectsToPreserve.has(this.videoPlane)) {
          this.scene.remove(this.videoPlane);
        }
        if (this.videoPlane.geometry) {
          this.videoPlane.geometry.dispose();
        }
        const material = this.videoPlane.material;
        if (material) {
          if (Array.isArray(material)) {
            material.forEach(mat => mat.dispose && mat.dispose());
          } else if (material.dispose) {
            material.dispose();
          }
        }
        this.videoPlane = null;
      }
      // Dispose video texture
      if (this.videoTexture) {
        this.videoTexture.dispose();
        this.videoTexture = null;
      }
      // Clear video URL and revoke object URL if it exists
      if (this.videoUrl) {
        URL.revokeObjectURL(this.videoUrl);
        this.videoUrl = null;
      }
      // Clear video file and related properties
      this.videoFile = null;
      this.videoDuration = 0;
      // Reset video position and size
      this.videoPosition = { x: 20, y: 20 };
      this.videoSize = { width: 300, height: 'auto' };
      // Clear projection canvas
      this.clearProjectionCanvas();

      // Remove text sprites
      Object.values(this.textSprites).forEach(sprite => {
        if (sprite && this.scene.children.includes(sprite) && !objectsToPreserve.has(sprite)) {
          this.scene.remove(sprite);
          if (sprite.material && sprite.material.map) {
            sprite.material.map.dispose();
          }
          if (sprite.material && sprite.material.dispose) {
            sprite.material.dispose();
          }
        }
      });

      // Remove timelapse meshes
      Object.values(this.timelapseMeshes).forEach(({mesh}) => {
        if (mesh && this.scene.children.includes(mesh) && !objectsToPreserve.has(mesh)) {
          this.scene.remove(mesh);
          if (mesh.geometry) {
            mesh.geometry.dispose();
          }
          if (Array.isArray(mesh.material)) {
            mesh.material.forEach(mat => mat.dispose && mat.dispose());
          } else if (mesh.material && mesh.material.dispose) {
            mesh.material.dispose();
          }
        }
      });

      // Remove any remaining markers/sprites by traversing scene
      const objectsToRemove = [];
      this.scene.traverse((object) => {
        if (!objectsToPreserve.has(object)) {
          // Check if it's a sprite or marker (not a light, ground, or axes)
          // Skip lights and their targets
          if (object instanceof THREE.Light || object instanceof THREE.Object3D && object.isLight) {
            return;
          }
          if (object instanceof THREE.Sprite || 
              (object instanceof THREE.Mesh && object !== this.groundMesh) ||
              (object instanceof THREE.Group && object !== this.axesGroup)) {
            objectsToRemove.push(object);
          }
        }
      });
      
      objectsToRemove.forEach(obj => {
        // Remove from scene (works even if nested in groups)
        if (obj.parent) {
          obj.parent.remove(obj);
        } else if (this.scene.children.includes(obj)) {
          this.scene.remove(obj);
        }
        // Dispose resources
        if (obj.geometry) {
          obj.geometry.dispose();
        }
        if (obj.material) {
          if (Array.isArray(obj.material)) {
            obj.material.forEach(mat => mat.dispose && mat.dispose());
          } else if (obj.material.dispose) {
            obj.material.dispose();
          }
        }
      });

      // Clear all data structures
      this.animations = [];
      this.smplSequences = [];
      this.meshes = {};
      this.customObjects = [];
      this.markersDatasets = {};
      this.forcesDatasets = {};
      this.forceArrows = [];
      this.textSprites = {};
      this.timelapseMeshes = {};
      
      // Reset frame data
      this.frames = [];
      this.frame = 0;
      this.time = 0;
      this.frameRate = 60;

      // Clear active subject
      this.activeSubject = null;

      // Render the scene
      if (this.renderer && this.scene && this.camera) {
        this.renderer.render(this.scene, this.camera);
      }

      console.log('Scene cleared successfully');
    },
  
    testScene() {
      console.log('Testing scene with a simple cube...');
  
      if (!this.scene) {
        console.log('Scene not initialized, initializing...');
        this.$nextTick(() => {
        this.initScene();
        });
      }
  
      // Create a simple test cube
      const geometry = new THREE.BoxGeometry(1, 1, 1);
      const material = new THREE.MeshLambertMaterial({ color: 0xff0000 });
      const cube = new THREE.Mesh(geometry, material);
      cube.position.set(0, 1, 0);
  
      // Remove any existing test cube
      const existingCube = this.scene.getObjectByName('testCube');
      if (existingCube) {
        this.scene.remove(existingCube);
      }
  
      cube.name = 'testCube';
      this.scene.add(cube);
  
      // Reset camera to look at the cube
      if (this.camera) {
        this.camera.position.set(3.33, 3.5, -2.30);
        this.camera.lookAt(0, 1, 0);
      }
  
      if (this.controls) {
        this.controls.target.set(0, 1, 0);
        this.controls.update();
      }
  
      // Force render
      if (this.renderer && this.scene && this.camera) {
        this.renderer.render(this.scene, this.camera);
      }
  
      console.log('Test cube added to scene');
    },
  
    toggleAxes() {
      this.showAxes = !this.showAxes;
      if (this.axesGroup) {
        this.axesGroup.visible = this.showAxes;
        this.renderer.render(this.scene, this.camera);
      }
  },
  }
  }
  </script>
  
  <style scoped>
  @import '../../assets/scss/session.css';
  </style>
