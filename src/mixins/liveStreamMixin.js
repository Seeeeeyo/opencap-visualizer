import * as THREE from 'three'
import { SMPL_SKELETON_EDGES } from '@/util/smplService.js'
import {
  buildMhrMesh,
  centerCameraOnMhrSequence,
  disposeMhrSequence,
  appendLiveMhrFrame as appendLiveMhrFramePayload,
  trimLiveMhrMotionBuffers,
  updateMhrSequenceFrame,
} from '@/util/mhrMesh.js'

export default {
  methods: {
    encodeFloat32ToBase64(float32Array) {
      if (!float32Array || float32Array.length === 0) return '';
      const bytes = new Uint8Array(float32Array.buffer);
      let binaryString = '';
      for (let i = 0; i < bytes.length; i++) {
        binaryString += String.fromCharCode(bytes[i]);
      }
      return btoa(binaryString);
    },
    
    decodeBase64ToFloat32(base64String) {
      if (!base64String) return null;
      const binaryString = atob(base64String);
      const len = binaryString.length;
      const bytes = new Uint8Array(len);
      for (let i = 0; i < len; i++) {
        bytes[i] = binaryString.charCodeAt(i);
      }
      return new Float32Array(bytes.buffer);
    },

    parseLiveFloat32Payload(payload, expectedFloatCount) {
      if (payload == null) return null;
      let arr = null;
      if (typeof payload === 'string') {
        arr = this.decodeBase64ToFloat32(payload);
      } else if (Array.isArray(payload)) {
        arr = new Float32Array(payload);
      } else if (payload instanceof Float32Array) {
        arr = payload;
      }
      if (!arr || arr.length === 0) return null;
      if (
        Number.isFinite(expectedFloatCount) &&
        expectedFloatCount > 0 &&
        arr.length !== expectedFloatCount
      ) {
        if (!this._liveFloat32MismatchLogged) {
          this._liveFloat32MismatchLogged = true;
          console.warn(
            '[live] Float32 payload length mismatch (further mismatches suppressed)',
            { expected: expectedFloatCount, actual: arr.length }
          );
        }
        return null;
      }
      return arr;
    },

    async createLiveSmplSequence(meta) {
      if (!meta || !meta.id) return null;

      const vertexCount = Number(meta.vertexCount || meta.vertex_count) || 0;
      const jointCount = Number(meta.jointCount || meta.joint_count) || 0;
      const fps = Number(meta.fps) > 0 ? Number(meta.fps) : (this.frameRate || 30);
      const skeletonEdges = Array.isArray(meta.skeleton_edges) && meta.skeleton_edges.length > 0
        ? meta.skeleton_edges
        : SMPL_SKELETON_EDGES;

      const templateVertices = this.parseLiveFloat32Payload(
        meta.vertices,
        vertexCount > 0 ? vertexCount * 3 : null
      );
      const templateJoints = jointCount > 0
        ? this.parseLiveFloat32Payload(meta.joints, jointCount * 3)
        : null;

      const isSkeletonOnly = !templateVertices || vertexCount <= 0;
      if (isSkeletonOnly && (!templateJoints || jointCount <= 0)) {
        console.warn('[live] SMPL subject requires template vertices and/or joints:', meta.id);
        return null;
      }

      const sceneReady = await this.ensureSceneReady();
      if (!sceneReady) {
        console.error('[live] Unable to prepare scene for live SMPL subject', meta.id);
        return null;
      }

      let geometry = null;
      let positionAttribute = null;
      let mesh = null;

      if (!isSkeletonOnly) {
        positionAttribute = new THREE.Float32BufferAttribute(
          templateVertices.slice(0, vertexCount * 3),
          3
        );
        geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', positionAttribute);
        if (meta.faces && meta.faces.length) {
          let facesArray = meta.faces;
          if (Array.isArray(facesArray[0])) {
            facesArray = facesArray.flat();
          }
          const typedIndices = facesArray.constructor === Uint16Array || facesArray.constructor === Uint32Array
            ? facesArray
            : (vertexCount > 65535 ? new Uint32Array(facesArray) : new Uint16Array(facesArray));
          geometry.setIndex(new THREE.BufferAttribute(typedIndices, 1));
        }
        geometry.computeVertexNormals();
        geometry.computeBoundingBox();
        geometry.computeBoundingSphere();

        const colorIndex = this.smplSequences.length % this.colors.length;
        const baseColor = this.colors[colorIndex] ? this.colors[colorIndex].clone() : new THREE.Color(0xd3d3d3);
        const material = new THREE.MeshPhongMaterial({
          color: baseColor,
          transparent: false,
          opacity: 1.0,
          side: THREE.DoubleSide
        });
        mesh = new THREE.Mesh(geometry, material);
        mesh.castShadow = false;
        mesh.receiveShadow = false;
        mesh.frustumCulled = false;
      }

      let skeleton = null;
      let skeletonAttribute = null;
      // Live mesh streams only need the surface; skip skeleton lines unless skeleton-only.
      const hasSkeleton = isSkeletonOnly && jointCount > 0 && skeletonEdges.length > 0;
      if (hasSkeleton) {
        const skeletonGeometry = new THREE.BufferGeometry();
        skeletonAttribute = new THREE.Float32BufferAttribute(
          new Float32Array(skeletonEdges.length * 2 * 3),
          3
        );
        skeletonGeometry.setAttribute('position', skeletonAttribute);
        const skeletonMaterial = new THREE.LineBasicMaterial({ color: 0xffb04a });
        skeleton = new THREE.LineSegments(skeletonGeometry, skeletonMaterial);
        skeleton.frustumCulled = false;
      }

      const colorIndex = this.smplSequences.length % this.colors.length;
      const baseColor = this.colors[colorIndex] ? this.colors[colorIndex].clone() : new THREE.Color(0xd3d3d3);

      const sequenceId = this.nextSmplSequenceId++;
      const sequence = {
        id: sequenceId,
        name: meta.label || meta.id,
        fileName: `live:${meta.id}`,
        gender: meta.gender || 'neutral',
        vertexCount,
        jointCount,
        frameCount: 0,
        fps,
        time: [],
        faces: meta.faces || [],
        vertices: new Float32Array(0),
        joints: new Float32Array(0),
        frameStride: vertexCount * 3,
        jointStride: jointCount * 3,
        mesh,
        geometry,
        positionAttribute,
        skeleton,
        skeletonAttribute,
        skeletonEdges,
        offset: new THREE.Vector3(0, 0, 0),
        rotation: new THREE.Euler(0, 0, 0, 'XYZ'),
        color: baseColor.clone(),
        baseColor: baseColor.clone(),
        displayColor: this.formatColor(baseColor),
        opacity: 1.0,
        visible: true,
        playable: true,
        showSkeleton: isSkeletonOnly,
        lastRenderedFrame: -1,
        speedMultiplier: 1.0,
        projectedFrames: null,
        projectedFramesBuffer: null,
        projectedFramesShape: null,
        projectedImageSize: null,
        projectionDirty: true,
        isLive: true,
        liveSubjectId: meta.id,
        liveHasMesh: !isSkeletonOnly
      };

      if (mesh && !this.scene.children.includes(mesh)) {
        this.scene.add(mesh);
      }
      if (skeleton && !this.scene.children.includes(skeleton)) {
        skeleton.visible = sequence.visible && sequence.showSkeleton;
        this.scene.add(skeleton);
      }

      if (templateVertices && sequence.frameStride > 0) {
        sequence.vertices = templateVertices.slice(0, sequence.frameStride);
        sequence.time = [0];
        sequence.frameCount = 1;
      }
      if (templateJoints && sequence.jointStride > 0) {
        sequence.joints = templateJoints.slice(0, sequence.jointStride);
        if (sequence.frameCount < 1) {
          sequence.time = [0];
          sequence.frameCount = 1;
        }
      }

      this.smplSequences.push(sequence);
      this.liveSmplIndices[meta.id] = sequenceId;

      if (!this.activeSubject || this.activeSubject.type !== 'smpl') {
        this.setActiveSubject('smpl', sequenceId);
      }

      if (!this.animateLoopStarted) {
        this.animate();
      }

      if (this.renderer && this.scene && this.camera) {
        this.renderer.render(this.scene, this.camera);
      }

      return sequence;
    },

    trimLiveSmplMotionBuffers(sequence) {
      if (!sequence || !sequence.isLive || !this.maxLiveFrames) return;
      const maxFrames = this.maxLiveFrames;
      if (!Array.isArray(sequence.time) || sequence.time.length <= maxFrames) return;

      const excess = sequence.time.length - maxFrames;
      sequence.time.splice(0, excess);

      const vertexStride = sequence.frameStride || 0;
      if (vertexStride > 0 && sequence.vertices && sequence.vertices.length >= excess * vertexStride) {
        sequence.vertices = sequence.vertices.slice(excess * vertexStride);
      }

      const jointStride = sequence.jointStride || 0;
      if (jointStride > 0 && sequence.joints && sequence.joints.length >= excess * jointStride) {
        sequence.joints = sequence.joints.slice(excess * jointStride);
      }

      sequence.frameCount = sequence.time.length;
    },

    appendLiveSmplFrame(sequence, streamData) {
      if (!sequence || !sequence.isLive || !streamData) return false;

      const t = typeof streamData.time === 'number'
        ? streamData.time
        : (sequence.time.length > 0 ? sequence.time[sequence.time.length - 1] : 0);

      const vertexStride = sequence.frameStride || 0;
      const jointStride = sequence.jointStride || 0;

      let frameVerts = null;
      if (sequence.liveHasMesh && vertexStride > 0 && streamData.vertices != null) {
        frameVerts = this.parseLiveFloat32Payload(streamData.vertices, vertexStride);
      }

      let frameJoints = null;
      if (jointStride > 0 && streamData.joints != null) {
        frameJoints = this.parseLiveFloat32Payload(streamData.joints, jointStride);
      }

      if (!frameVerts && !frameJoints) {
        return false;
      }

      sequence.time.push(t);

      if (frameVerts && vertexStride > 0) {
        const prev = sequence.vertices || new Float32Array(0);
        const next = new Float32Array(prev.length + vertexStride);
        if (prev.length > 0) next.set(prev);
        next.set(frameVerts, prev.length);
        sequence.vertices = next;
      }

      if (frameJoints && jointStride > 0) {
        const prev = sequence.joints || new Float32Array(0);
        const next = new Float32Array(prev.length + jointStride);
        if (prev.length > 0) next.set(prev);
        next.set(frameJoints, prev.length);
        sequence.joints = next;
      }

      sequence.frameCount = sequence.time.length;
      this.trimLiveSmplMotionBuffers(sequence);
      return true;
    },

    updateLiveSmplSequences() {
      Object.values(this.liveSmplIndices).forEach((sequenceId) => {
        const sequence = this.smplSequences.find((seq) => seq.id === sequenceId);
        if (!sequence || !sequence.isLive || sequence.frameCount < 1) return;
        const frameIndex = sequence.frameCount - 1;
        if (sequence.lastRenderedFrame === frameIndex) {
          return;
        }
        this.updateSmplSequenceFrame(sequence, frameIndex, true);
      });
    },

    removeLiveSmplSequences() {
      const ids = Object.values(this.liveSmplIndices);
      ids.forEach((sequenceId) => this.removeSmplSequence(sequenceId));
      this.liveSmplIndices = {};
    },

    async createLiveMhrSequence(meta) {
      if (!meta || !meta.id) return null;

      const vertexCount = Number(meta.vertexCount || meta.vertex_count) || 0;
      const fps = Number(meta.fps) > 0 ? Number(meta.fps) : (this.frameRate || 30);
      const templateVertices = this.parseLiveFloat32Payload(
        meta.vertices,
        vertexCount > 0 ? vertexCount * 3 : null
      );

      if (!templateVertices || vertexCount <= 0) {
        console.warn('[live] MHR subject requires template vertices:', meta.id);
        return null;
      }

      const sceneReady = await this.ensureSceneReady();
      if (!sceneReady) {
        console.error('[live] Unable to prepare scene for live MHR subject', meta.id);
        return null;
      }

      const colorIndex = this.mhrSequences.length % this.colors.length;
      const baseColor = this.colors[colorIndex]
        ? this.colors[colorIndex].getHex()
        : 0x7ec8e3;
      const built = buildMhrMesh(meta, templateVertices, baseColor);
      if (!built || !built.mesh) return null;

      const sequenceId = this.nextMhrSequenceId++;
      const sequence = {
        id: sequenceId,
        name: meta.label || meta.id,
        fileName: `live:${meta.id}`,
        vertexCount,
        frameCount: 0,
        fps,
        time: [],
        faces: meta.faces || [],
        vertices: new Float32Array(0),
        frameStride: vertexCount * 3,
        mesh: built.mesh,
        geometry: built.geometry,
        positionAttribute: built.positionAttribute,
        offset: new THREE.Vector3(0, 0, 0),
        rotation: new THREE.Euler(0, 0, 0, 'XYZ'),
        color: new THREE.Color(baseColor),
        visible: true,
        lastRenderedFrame: -1,
        isLive: true,
        liveSubjectId: meta.id,
        liveHasMesh: true,
      };

      if (!this.scene.children.includes(built.mesh)) {
        this.scene.add(built.mesh);
      }

      sequence.vertices = templateVertices.slice(0, sequence.frameStride);
      sequence.time = [0];
      sequence.frameCount = 1;

      this.mhrSequences.push(sequence);
      this.liveMhrIndices[meta.id] = sequenceId;

      if (!this.animateLoopStarted) {
        this.animate();
      }

      if (this.renderer && this.scene && this.camera) {
        this.renderer.render(this.scene, this.camera);
      }

      return sequence;
    },

    appendLiveMhrFrame(sequence, streamData) {
      const appended = appendLiveMhrFramePayload(sequence, streamData, (payload, expected) => {
        return this.parseLiveFloat32Payload(payload, expected);
      });
      if (appended) {
        trimLiveMhrMotionBuffers(sequence, this.maxLiveFrames);
      }
      return appended;
    },

    updateLiveMhrSequences() {
      Object.values(this.liveMhrIndices).forEach((sequenceId) => {
        const sequence = this.mhrSequences.find((seq) => seq.id === sequenceId);
        if (!sequence || !sequence.isLive || sequence.frameCount < 1) return;
        const frameIndex = sequence.frameCount - 1;
        if (sequence.lastRenderedFrame === frameIndex) return;
        updateMhrSequenceFrame(sequence, frameIndex, true);
      });
    },

    removeLiveMhrSequences() {
      const ids = Object.values(this.liveMhrIndices);
      ids.forEach((sequenceId) => this.removeMhrSequence(sequenceId));
      this.liveMhrIndices = {};
    },

    removeMhrSequence(sequenceId) {
      const index = this.mhrSequences.findIndex((seq) => seq.id === sequenceId);
      if (index === -1) return;
      const sequence = this.mhrSequences[index];
      disposeMhrSequence(sequence, this.scene);
      this.mhrSequences.splice(index, 1);
    },

    centerCameraOnMhrSequence(sequence) {
      centerCameraOnMhrSequence(sequence, this.camera, this.controls, this.renderer, this.scene);
    },

  handleLiveCameraPreview(raw) {
    if (!raw || typeof raw !== 'object') return;
    const data = raw.data || raw.image || raw.jpeg || raw.base64;
    if (typeof data !== 'string' || !data) return;
    const mime = String(raw.mime || raw.contentType || 'image/jpeg').trim() || 'image/jpeg';
    const dataUrl = data.startsWith('data:')
      ? data
      : `data:${mime};base64,${data}`;

    if (this.liveCameraPreviewObjectUrl) {
      URL.revokeObjectURL(this.liveCameraPreviewObjectUrl);
      this.liveCameraPreviewObjectUrl = null;
    }

    // Prefer blob URLs so Vue doesn't retain giant data: strings in reactive state.
    try {
      const comma = dataUrl.indexOf(',');
      const b64 = comma >= 0 ? dataUrl.slice(comma + 1) : data;
      const binary = atob(b64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i += 1) {
        bytes[i] = binary.charCodeAt(i);
      }
      const blob = new Blob([bytes], { type: mime });
      this.liveCameraPreviewObjectUrl = URL.createObjectURL(blob);
      this.liveCameraPreviewUrl = this.liveCameraPreviewObjectUrl;
    } catch (e) {
      this.liveCameraPreviewUrl = dataUrl;
    }

    if (!this.liveCameraPreviewClosed) {
      this.liveCameraPreviewVisible = true;
    }
  },

  clearLiveCameraPreview() {
    if (this.liveCameraPreviewObjectUrl) {
      URL.revokeObjectURL(this.liveCameraPreviewObjectUrl);
      this.liveCameraPreviewObjectUrl = null;
    }
    this.liveCameraPreviewUrl = null;
    this.liveCameraPreviewVisible = false;
  },

  closeLiveCameraPreview() {
    this.liveCameraPreviewClosed = true;
    this.clearLiveCameraPreview();
  },

  toggleLiveCameraPreviewMinimized() {
    this.liveCameraPreviewMinimized = !this.liveCameraPreviewMinimized;
    this.liveCameraPreviewSize.width = this.liveCameraPreviewMinimized ? 200 : 300;
  },

  startLiveCameraPreviewDrag(event) {
    const clientX = event.clientX || (event.touches && event.touches[0].clientX);
    const clientY = event.clientY || (event.touches && event.touches[0].clientY);
    if (!clientX || !clientY) return;
    this.liveCameraPreviewDragging = true;
    this.liveCameraPreviewDragOffset = {
      x: clientX - this.liveCameraPreviewPosition.x,
      y: clientY - this.liveCameraPreviewPosition.y
    };
    if (event.type === 'mousedown') {
      window.addEventListener('mousemove', this.doLiveCameraPreviewDrag);
      window.addEventListener('mouseup', this.stopLiveCameraPreviewDrag);
    } else {
      window.addEventListener('touchmove', this.doLiveCameraPreviewDrag);
      window.addEventListener('touchend', this.stopLiveCameraPreviewDrag);
    }
    event.preventDefault();
  },

  doLiveCameraPreviewDrag(event) {
    if (!this.liveCameraPreviewDragging) return;
    const clientX = event.clientX || (event.touches && event.touches[0].clientX);
    const clientY = event.clientY || (event.touches && event.touches[0].clientY);
    if (!clientX || !clientY) return;
    const viewport = {
      width: window.innerWidth || document.documentElement.clientWidth,
      height: window.innerHeight || document.documentElement.clientHeight
    };
    this.liveCameraPreviewPosition = {
      x: clientX - this.liveCameraPreviewDragOffset.x,
      y: clientY - this.liveCameraPreviewDragOffset.y
    };
    const width = Number(this.liveCameraPreviewSize.width) || 300;
    if (this.liveCameraPreviewPosition.x < -width + 100) {
      this.liveCameraPreviewPosition.x = -width + 100;
    }
    if (this.liveCameraPreviewPosition.x > viewport.width - 100) {
      this.liveCameraPreviewPosition.x = viewport.width - 100;
    }
    if (this.liveCameraPreviewPosition.y < 0) {
      this.liveCameraPreviewPosition.y = 0;
    }
    if (this.liveCameraPreviewPosition.y > viewport.height - 50) {
      this.liveCameraPreviewPosition.y = viewport.height - 50;
    }
    event.preventDefault();
  },

  stopLiveCameraPreviewDrag() {
    this.liveCameraPreviewDragging = false;
    window.removeEventListener('mousemove', this.doLiveCameraPreviewDrag);
    window.removeEventListener('mouseup', this.stopLiveCameraPreviewDrag);
    window.removeEventListener('touchmove', this.doLiveCameraPreviewDrag);
    window.removeEventListener('touchend', this.stopLiveCameraPreviewDrag);
  },

  startLiveCameraPreviewResize(event) {
    const clientX = event.clientX || (event.touches && event.touches[0].clientX);
    const clientY = event.clientY || (event.touches && event.touches[0].clientY);
    if (!clientX || !clientY) return;
    this.liveCameraPreviewResizing = true;
    this.liveCameraPreviewResizeStart = {
      x: clientX,
      y: clientY,
      width: Number(this.liveCameraPreviewSize.width) || 300
    };
    if (event.type === 'mousedown') {
      window.addEventListener('mousemove', this.doLiveCameraPreviewResize);
      window.addEventListener('mouseup', this.stopLiveCameraPreviewResize);
    } else {
      window.addEventListener('touchmove', this.doLiveCameraPreviewResize);
      window.addEventListener('touchend', this.stopLiveCameraPreviewResize);
    }
    event.preventDefault();
  },

  doLiveCameraPreviewResize(event) {
    if (!this.liveCameraPreviewResizing) return;
    const clientX = event.clientX || (event.touches && event.touches[0].clientX);
    if (!clientX) return;
    const delta = clientX - this.liveCameraPreviewResizeStart.x;
    const newWidth = Math.max(160, Math.min(720, this.liveCameraPreviewResizeStart.width + delta));
    this.liveCameraPreviewSize = { ...this.liveCameraPreviewSize, width: newWidth };
    event.preventDefault();
  },

  stopLiveCameraPreviewResize() {
    this.liveCameraPreviewResizing = false;
    window.removeEventListener('mousemove', this.doLiveCameraPreviewResize);
    window.removeEventListener('mouseup', this.stopLiveCameraPreviewResize);
    window.removeEventListener('touchmove', this.doLiveCameraPreviewResize);
    window.removeEventListener('touchend', this.stopLiveCameraPreviewResize);
  },

    scheduleLiveProbe(delayMs = 3000) {
      if (this.liveAutoConnectTimer) clearTimeout(this.liveAutoConnectTimer);
      this.liveAutoConnectTimer = setTimeout(() => this.probeLiveServer(), delayMs);
    },

    probeLiveServer() {
      this.liveAutoConnectTimer = null;
      if (!this.liveAutoConnect || this.liveSocket) return;

      let probe;
      try {
        probe = new WebSocket(this.liveUrl || 'ws://localhost:8765');
      } catch (e) {
        this.scheduleLiveProbe();
        return;
      }

      // Safety: close the probe after 3 s if it hasn't resolved yet
      const safetyTimer = setTimeout(() => {
        if (probe.readyState === WebSocket.CONNECTING) {
          probe.onopen = probe.onerror = probe.onclose = null;
          probe.close();
          this.scheduleLiveProbe();
        }
      }, 3000);

      probe.onopen = () => {
        clearTimeout(safetyTimer);
        probe.onopen = probe.onerror = probe.onclose = null;
        probe.close();
        if (this.liveAutoConnect && !this.liveSocket) {
          this.connectLiveStream();
        }
      };

      probe.onerror = () => {
        clearTimeout(safetyTimer);
        probe.onopen = probe.onerror = probe.onclose = null;
        this.scheduleLiveProbe();
      };

      probe.onclose = () => {
        clearTimeout(safetyTimer);
        probe.onopen = probe.onerror = probe.onclose = null;
        if (!this.liveSocket) this.scheduleLiveProbe();
      };
    },

    onLiveAutoConnectToggle(val) {
      if (val) {
        // User re-enabled: start probing immediately
        this.probeLiveServer();
      } else {
        // User disabled: cancel any pending probe
        if (this.liveAutoConnectTimer) {
          clearTimeout(this.liveAutoConnectTimer);
          this.liveAutoConnectTimer = null;
        }
      }
    },

    connectLiveStream() {
      if (this.liveSocket) {
        this.disconnectLiveStream();
      }

      // Expand the section when connecting
      this.showLiveStreamDetails = true;

      try {
        this.liveStatus = 'connecting';
        // Mount #mocap before init arrives (ensureSceneReady needs $refs.mocap).
        this.liveMode = true;
        this.liveCameraPreviewClosed = false;
        this.$nextTick(() => {
          this.attachMocapResizeObserver();
          this.onResize();
        });
        const socket = new WebSocket(this.liveUrl);
        this.liveSocket = socket;

        socket.onopen = () => {
          this.liveStatus = 'connected';
          this.liveMode = true;
          this.isLivestreamModeEnabled = true;
          this.showLiveStreamDetails = true; // Keep expanded when connected
          console.log('[live] Connected to', this.liveUrl);
        };

        socket.onclose = () => {
          console.log('[live] Disconnected');
          this.disconnectLiveStream();
        };

        socket.onerror = (err) => {
          console.error('[live] WebSocket error', err);
          this.liveStatus = 'error';
        };

        this.liveMessageQueue = Promise.resolve();
        socket.onmessage = (event) => {
          const browserReceivedWallTimeMs = Date.now();
          const browserReceivedPerfMs = performance.now();
          let msg;
          try {
            msg = JSON.parse(event.data);
          } catch (e) {
            console.error('[live] Failed to parse message', e);
            return;
          }
          if (msg && typeof msg === 'object') {
            msg.browserReceivedWallTimeMs = browserReceivedWallTimeMs;
            msg.browserReceivedPerfMs = browserReceivedPerfMs;
          }
          this.liveMessageQueue = this.liveMessageQueue
            .then(() => this.processLiveWebSocketMessage(msg))
            .catch((e) => console.error('[live] Message handler error', e));
        };
      } catch (e) {
        console.error('[live] Failed to connect', e);
        this.liveStatus = 'error';
      }
    },

    disconnectLiveStream(explicit = false) {
      if (explicit) {
        // User pressed Disconnect: pause auto-connect so it doesn't immediately reconnect
        this.liveAutoConnect = false;
        if (this.liveAutoConnectTimer) {
          clearTimeout(this.liveAutoConnectTimer);
          this.liveAutoConnectTimer = null;
        }
      }

      if (this.liveSocket) {
        this.liveSocket.onclose = null; // prevent recursive call
        this.liveSocket.close();
      }
      this.liveSocket = null;
      this.liveStatus = 'disconnected';

      // Natural drop (not user-initiated): resume probing if auto-connect is still on
      if (!explicit && this.liveAutoConnect) {
        this.scheduleLiveProbe(3000);
      }
      this.liveMode = false;
      this.liveAnimationIndices = {};
      this.removeLiveSmplSequences();
      this.disposeLiveTargetMesh();
      this.disposeLiveCaptureCamera();
      this.clearScene();
      if (
        this.animations.length === 0 &&
        this.smplSequences.length === 0 &&
        this.markerSpheres.length === 0
      ) {
        this.sceneInitializing = false;
      }
      this.liveBodyStyle = {};
      this.liveBodyStyleDirty = false;
      this.resetPanelMirrors(this.$route && this.$route.query && this.$route.query.mirror === 'true');
      this.liveSubjectVisibility = {};
      this.liveSubjectIds = [];
      this.liveCameraCentered = false;
      this.livePrevKeyframeArrivalPerf = null;
      this.liveLastKeyframeArrivalPerf = null;
      this.liveLastVisualUpdatePerf = null;
      this.liveObservedHz = null;
      this.liveNominalHz = null;
      this.liveCaptureToScreenLowerBoundMs = null;
      this.livePhoneCaptureDeliveryMs = null;
      this.livePhoneServerHoldMs = null;
      this.liveHostFrameLatencyMs = null;
      this.liveHostProcessingLatencyMs = null;
      this.liveTransportLatencyMs = null;
      this.liveBrowserQueueLatencyMs = null;
      this.livePendingLatencySample = null;
      this._liveFloat32MismatchLogged = false;
      if (this.liveTrialScoresTimer) {
        clearTimeout(this.liveTrialScoresTimer);
        this.liveTrialScoresTimer = null;
      }
      this.liveTrialScores = { show: false, scores: [], labels: [], title: '', colors: [] };
      this.liveRepetition = { show: false, current: 0, total: 0 };
      this.resetLiveTargetState();
      this.resetLiveCaptureCamera();
      this.clearLiveCameraPreview();
      this.liveMessageQueue = Promise.resolve();
    },

    updateLiveLatencyMetric(name, value) {
      if (!Number.isFinite(value)) return;
      const bounded = Math.max(0, value);
      const previous = this[name];
      this[name] = Number.isFinite(previous)
        ? (0.2 * bounded) + (0.8 * previous)
        : bounded;
    },

    recordLiveFrameRendered() {
      const sample = this.livePendingLatencySample;
      if (!sample) return;
      this.livePendingLatencySample = null;

      const renderedWallTimeMs = Date.now();
      const renderedPerfMs = performance.now();
      if (Number.isFinite(sample.captureDeliveryMs)) {
        this.updateLiveLatencyMetric('livePhoneCaptureDeliveryMs', sample.captureDeliveryMs);
      }
      if (Number.isFinite(sample.phoneServerHoldMs)) {
        this.updateLiveLatencyMetric('livePhoneServerHoldMs', sample.phoneServerHoldMs);
      }
      if (Number.isFinite(sample.hostReceiveWallTimeMs)) {
        const hostToScreenMs = renderedWallTimeMs - sample.hostReceiveWallTimeMs;
        this.updateLiveLatencyMetric('liveHostFrameLatencyMs', hostToScreenMs);
        if (Number.isFinite(sample.captureDeliveryMs)) {
          this.updateLiveLatencyMetric(
            'liveCaptureToScreenLowerBoundMs',
            sample.captureDeliveryMs +
              (Number.isFinite(sample.phoneServerHoldMs) ? sample.phoneServerHoldMs : 0) +
              hostToScreenMs
          );
        }
      }
      if (
        Number.isFinite(sample.hostReceiveWallTimeMs) &&
        Number.isFinite(sample.serverWallTimeMs)
      ) {
        this.updateLiveLatencyMetric(
          'liveHostProcessingLatencyMs',
          sample.serverWallTimeMs - sample.hostReceiveWallTimeMs
        );
      }
      if (Number.isFinite(sample.serverWallTimeMs)) {
        this.updateLiveLatencyMetric(
          'liveTransportLatencyMs',
          renderedWallTimeMs - sample.serverWallTimeMs
        );
      }
      if (Number.isFinite(sample.browserReceivedPerfMs)) {
        this.updateLiveLatencyMetric(
          'liveBrowserQueueLatencyMs',
          renderedPerfMs - sample.browserReceivedPerfMs
        );
      }
    },

    formatLiveCaptureCameraValue(field, value) {
      const num = Number(value);
      if (!Number.isFinite(num)) return value;
      if (field === 'position') return num.toFixed(3);
      return num.toFixed(1);
    },

    async processLiveWebSocketMessage(msg) {
      if (msg.type === 'init') {
        if (this.isCameraOnlyLiveInit(msg)) {
          this.handleLiveCameraUpdate(msg);
        } else {
          await this.handleLiveInit(msg);
        }
      } else if (msg.type === 'captureCamera') {
        if (msg.captureCamera !== undefined) {
          this.handleLiveCaptureCamera(msg.captureCamera);
        }
        if (msg.cameraPreview) this.handleLiveCameraPreview(msg.cameraPreview);
      } else if (msg.type === 'cameraPreview') {
        this.handleLiveCameraPreview(msg.cameraPreview !== undefined ? msg.cameraPreview : msg);
      } else if (msg.type === 'camera') {
        this.handleLiveCameraUpdate(msg);
      } else if (msg.type === 'frame') {
        this.handleLiveFrame(msg);
      } else if (msg.type === 'target') {
        this.handleLiveTargetMessage(msg);
      } else if (msg.type === 'subjectVisibility') {
        this.setLiveSubjectVisibility(msg.subjectId, msg.visible !== false);
      } else if (msg.type === 'bodyStyle') {
        this.handleLiveBodyStyleMessage(msg);
      } else if (msg.type === 'sound') {
        this.playLiveSound(msg.sound);
      } else if (msg.type === 'notification') {
        this.handleLiveNotificationMessage(msg);
      } else if (msg.type === 'dismissNotification') {
        if (msg.id != null) {
          this.dismissLiveNotification(msg.id);
        } else {
          this.dismissAllLiveNotifications({ keepTimedSuccess: true });
        }
      } else if (msg.type === 'trialScores') {
        this.showLiveTrialScores(msg);
      } else if (msg.type === 'hideScores') {
        this.hideLiveTrialScores();
      } else if (msg.type === 'repetition') {
        this.showLiveRepetition(msg);
      } else if (msg.type === 'hideRepetition') {
        this.hideLiveRepetition();
      }
    },

    setLiveSubjectVisibility(subjectId, visible) {
      this.$set(this.liveSubjectVisibility, subjectId, visible);
      const animIdx = this.liveAnimationIndices[subjectId];
      if (animIdx === undefined) return;
      const prefix = `anim${animIdx}_`;
      Object.entries(this.meshes).forEach(([key, mesh]) => {
        if (key.startsWith(prefix)) {
          mesh.visible = visible;
        }
      });
      // After re-showing the subject, re-apply per-body FOV styles so legs that
      // should stay hidden are not forced visible by the subject-level toggle.
      if (visible) {
        this.liveBodyStyleDirty = true;
        this.applyLiveBodyStyle({ render: false });
      }
      if (this.renderer && this.scene && this.camera) {
        this.renderer.render(this.scene, this.camera);
      }
    },

    handleLiveBodyStyleMessage(msg) {
      const subjectId = msg.subjectId
        || Object.keys(this.liveAnimationIndices)[0]
        || null;
      if (!subjectId) return;
      const incoming = msg.bodyStyle && typeof msg.bodyStyle === 'object'
        ? msg.bodyStyle
        : {};
      const merged = {
        ...(this.liveBodyStyle[subjectId] || {}),
      };
      Object.entries(incoming).forEach(([bodyName, props]) => {
        if (!props || typeof props !== 'object') return;
        merged[bodyName] = {
          ...(merged[bodyName] || {}),
          ...props,
        };
      });
      this.$set(this.liveBodyStyle, subjectId, merged);
      this.liveBodyStyleDirty = true;
      // Apply immediately so hide/show does not wait for the next render tick.
      this.applyLiveBodyStyle();
      if (this.renderer && this.scene && this.camera) {
        this.renderer.render(this.scene, this.camera);
      }
    },

    normalizeLiveNotificationFontSize(fontSize) {
      if (typeof fontSize === 'number' && Number.isFinite(fontSize) && fontSize > 0) {
        return `${fontSize}px`;
      }

      if (typeof fontSize !== 'string') {
        return null;
      }

      const normalized = fontSize.trim();
      if (!normalized) {
        return null;
      }

      if (/^\d+(\.\d+)?$/.test(normalized)) {
        return `${normalized}px`;
      }

      if (/^\d+(\.\d+)?(px|rem|em|vw|vh|%)$/.test(normalized)) {
        return normalized;
      }

      return null;
    },

    liveNotificationColor(level) {
      if (level === 'error') return 'red darken-2';
      if (level === 'warning') return 'orange darken-2';
      if (level === 'success') return 'green darken-2';
      return 'indigo darken-2';
    },

    liveNotificationIcon(level) {
      if (level === 'error') return 'mdi-alert-circle';
      if (level === 'warning') return 'mdi-alert';
      if (level === 'success') return 'mdi-check-circle';
      return 'mdi-information';
    },

    // Cues are synthesized rather than loaded from a file: nothing to ship with
    // the build, and no decode delay between the hand landing on the target and
    // the patient hearing it.
    liveSoundTones(name) {
      if (name === 'success') return [880.0, 1108.73, 1318.51];  // rising A major
      if (name === 'failure') return [392.0, 293.66];            // falling G -> D
      return null;
    },

    ensureLiveAudioContext() {
      if (this.liveAudioContext) return this.liveAudioContext;
      const Ctor = window.AudioContext || window.webkitAudioContext;
      if (!Ctor) return null;
      try {
        this.liveAudioContext = new Ctor();
      } catch (e) {
        return null;
      }
      // Autoplay rules keep the context suspended until the page is touched,
      // so the first click or keypress anywhere unblocks every later cue.
      const resume = () => {
        if (this.liveAudioContext && this.liveAudioContext.state === 'suspended') {
          this.liveAudioContext.resume().catch(() => {});
        }
      };
      ['pointerdown', 'keydown'].forEach((event) => {
        window.addEventListener(event, resume, { passive: true });
      });
      return this.liveAudioContext;
    },

    playLiveSound(name) {
      const kind = String(name || '').toLowerCase();
      if (kind === 'success') {
        const now = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
        if (now - (this.liveTargetSuccessSoundAt || 0) < 1500) return;
        this.liveTargetSuccessSoundAt = now;
      }
      const tones = this.liveSoundTones(kind);
      if (!tones) return;
      const ctx = this.ensureLiveAudioContext();
      if (!ctx) return;
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});

      const step = 0.1;
      tones.forEach((frequency, index) => {
        const start = ctx.currentTime + index * step;
        const end = start + step * 1.8;
        const oscillator = ctx.createOscillator();
        const gain = ctx.createGain();
        oscillator.type = 'sine';
        oscillator.frequency.setValueAtTime(frequency, start);
        // Ramped rather than switched: a square-edged gain clicks.
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.exponentialRampToValueAtTime(0.25, start + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, end);
        oscillator.connect(gain);
        gain.connect(ctx.destination);
        oscillator.start(start);
        oscillator.stop(end + 0.02);
      });
    },

    handleLiveNotificationMessage(msg) {
      const level = msg.level || 'info';
      // Success is a flash of confirmation, not a sticky overlay. duration 0
      // used to mean "until dismissed", which left the banner up for the rest
      // of the trial; treat that as the five-second default instead.
      let duration = msg.duration ?? 5000;
      if (level === 'success' && !(Number(duration) > 0)) {
        duration = 5000;
      }
      const fontSize = this.normalizeLiveNotificationFontSize(msg.fontSize ?? msg.font_size ?? null);
      const append = msg.append === true;

      if (!append) {
        this.dismissAllLiveNotifications();
      }

      if (Array.isArray(msg.messages) && msg.messages.length > 0) {
        msg.messages.forEach((text) => {
          if (text != null && String(text).trim()) {
            this.addLiveNotification(String(text), level, duration, fontSize);
          }
        });
        return;
      }

      this.addLiveNotification(msg.message || '', level, duration, fontSize);
    },

    addLiveNotification(message, level = 'info', duration = 5000, fontSize = null) {
      const id = ++this.liveNotificationIdCounter;
      this.liveNotifications.push({
        id,
        message,
        level,
        fontSize
      });

      if (duration > 0) {
        this.scheduleLiveNotificationDismiss(id, duration);
      }
    },

    scheduleLiveNotificationDismiss(id, duration) {
      if (this.liveNotificationTimers[id]) {
        clearTimeout(this.liveNotificationTimers[id]);
      }

      this.liveNotificationTimers[id] = setTimeout(() => {
        this.dismissLiveNotification(id);
      }, duration);
    },

    dismissLiveNotification(id) {
      const index = this.liveNotifications.findIndex((notification) => notification.id === id);
      if (index >= 0) {
        this.liveNotifications.splice(index, 1);
      }

      if (this.liveNotificationTimers[id]) {
        clearTimeout(this.liveNotificationTimers[id]);
        delete this.liveNotificationTimers[id];
      }
    },

    dismissAllLiveNotifications(options = {}) {
      const keepTimedSuccess = options.keepTimedSuccess === true;
      if (!keepTimedSuccess) {
        Object.values(this.liveNotificationTimers).forEach((timerId) => clearTimeout(timerId));
        this.liveNotificationTimers = {};
        this.liveNotifications = [];
        return;
      }
      const kept = [];
      this.liveNotifications.forEach((notification) => {
        const timed = notification.level === 'success' && this.liveNotificationTimers[notification.id];
        if (timed) {
          kept.push(notification);
        } else if (this.liveNotificationTimers[notification.id]) {
          clearTimeout(this.liveNotificationTimers[notification.id]);
          delete this.liveNotificationTimers[notification.id];
        }
      });
      this.liveNotifications = kept;
    },

    showLiveTrialScores(msg) {
      const raw = Array.isArray(msg.scores) ? msg.scores : [];
      const scores = raw.map(v => Math.min(100, Math.max(0, Number(v) || 0)));
      const labels = Array.isArray(msg.labels) ? msg.labels.slice(0, scores.length) : [];
      const title = typeof msg.title === 'string' && msg.title.trim() ? msg.title.trim() : '';
      const colors = Array.isArray(msg.colors) ? msg.colors.slice(0, scores.length) : [];
      this.liveTrialScores = { show: true, scores, labels, title, colors };
    },

    hideLiveTrialScores() {
      if (this.liveTrialScoresTimer) {
        clearTimeout(this.liveTrialScoresTimer);
        this.liveTrialScoresTimer = null;
      }
      this.liveTrialScores = { show: false, scores: [], labels: [], title: '', colors: [] };
    },

    showLiveRepetition(msg) {
      const source = (msg && msg.repetition && typeof msg.repetition === 'object')
        ? msg.repetition
        : msg;
      const current = Number(source && source.current);
      const total = Number(source && source.total);
      if (!Number.isFinite(current) || !Number.isFinite(total) || total < 1 || current < 0) {
        return;
      }
      this.liveRepetition = {
        show: true,
        current: Math.trunc(current),
        total: Math.trunc(total)
      };
    },

    hideLiveRepetition() {
      this.liveRepetition = { show: false, current: 0, total: 0 };
    },

    defaultLiveTargetState() {
      return {
        enabled: false,
        streamControlled: false,
        subjectId: null,
        objectType: 'sphere',
        size: 0.15,
        position: { x: 0.5, y: 1.0, z: 0 },
        rotation: { x: 0, y: 0, z: 0 },
        color: '#ff3b30',
        opacity: 0.9
      };
    },

    resetLiveTargetState({ preserveManual = false } = {}) {
      const current = this.liveTarget || this.defaultLiveTargetState();
      const keepManual = preserveManual && current.enabled && !current.streamControlled;
      const next = keepManual
        ? {
            ...this.defaultLiveTargetState(),
            enabled: true,
            streamControlled: false,
            subjectId: current.subjectId || null,
            objectType: current.objectType || 'sphere',
            size: current.size,
            position: { ...current.position },
            rotation: { ...(current.rotation || { x: 0, y: 0, z: 0 }) },
            color: current.color || '#ff3b30',
            opacity: current.opacity ?? 0.9
          }
        : this.defaultLiveTargetState();

      this.disposeLiveTargetMesh();
      this.$set(this, 'liveTarget', next);
    },

    disposeLiveTargetMesh() {
      if (!this.liveTargetMesh) return;
      if (this.scene && this.liveTargetMesh.parent) {
        this.liveTargetMesh.parent.remove(this.liveTargetMesh);
      }
      if (this.liveTargetMesh.geometry) {
        this.liveTargetMesh.geometry.dispose();
      }
      const material = this.liveTargetMesh.material;
      if (Array.isArray(material)) {
        material.forEach(mat => mat.dispose && mat.dispose());
      } else if (material && material.dispose) {
        material.dispose();
      }
      this.liveTargetMesh = null;
    },

    normalizeLiveTargetPosition(value) {
      if (Array.isArray(value) && value.length >= 3) {
        const parsed = value.slice(0, 3).map(item => Number(item));
        return parsed.every(Number.isFinite)
          ? { x: parsed[0], y: parsed[1], z: parsed[2] }
          : null;
      }
      if (value && typeof value === 'object') {
        const x = Number(value.x);
        const y = Number(value.y);
        const z = Number(value.z);
        return [x, y, z].every(Number.isFinite) ? { x, y, z } : null;
      }
      return null;
    },

    normalizeLiveTargetRotation(value, unit = 'degrees') {
      const normalized = this.normalizeLiveTargetPosition(value);
      if (!normalized) return null;
      if (unit === 'radians') {
        return {
          x: THREE.Math.radToDeg(normalized.x),
          y: THREE.Math.radToDeg(normalized.y),
          z: THREE.Math.radToDeg(normalized.z)
        };
      }
      return normalized;
    },

    normalizeLiveTargetSpec(msg) {
      const raw = msg && msg.target !== undefined ? msg.target : msg;
      if (raw === false || raw === null) {
        return { enabled: false, streamControlled: true };
      }
      if (!raw || typeof raw !== 'object') {
        return null;
      }

      const validTypes = new Set(this.liveTargetObjectTypes.map(item => item.value));
      const requestedType = raw.objectType || raw.object_type || raw.shape || raw.geometry || raw.targetType;
      const objectType = validTypes.has(requestedType) ? requestedType : (raw.type && validTypes.has(raw.type) ? raw.type : null);

      let size = raw.size ?? raw.radius ?? raw.diameter;
      if (Array.isArray(size)) {
        size = Math.max(...size.map(item => Number(item)).filter(Number.isFinite));
      }
      const numericSize = Number(size);

      const position =
        this.normalizeLiveTargetPosition(raw.worldPosition) ||
        this.normalizeLiveTargetPosition(raw.world_position) ||
        this.normalizeLiveTargetPosition(raw.absolutePosition) ||
        this.normalizeLiveTargetPosition(raw.absolute_position) ||
        this.normalizeLiveTargetPosition(raw.position) ||
        this.normalizeLiveTargetPosition(raw.pos);
      const rotation =
        this.normalizeLiveTargetRotation(raw.rotationDegrees || raw.rotation_degrees || raw.rotation, 'degrees') ||
        this.normalizeLiveTargetRotation(raw.rotationRadians || raw.rotation_radians, 'radians');

      const spec = {
        enabled: raw.visible === false || raw.enabled === false ? false : true,
        streamControlled: true
      };
      if (objectType) spec.objectType = objectType;
      if (Number.isFinite(numericSize) && numericSize > 0) {
        spec.size = Math.min(Math.max(numericSize, 0.01), 5);
      }
      if (position) spec.position = position;
      if (rotation) spec.rotation = rotation;
      if (typeof raw.color === 'string') spec.color = raw.color;
      if (Number.isFinite(Number(raw.opacity))) {
        spec.opacity = Math.min(Math.max(Number(raw.opacity), 0), 1);
      }
      if (raw.subjectId || raw.subject_id) {
        spec.subjectId = raw.subjectId || raw.subject_id;
      }
      return spec;
    },

    handleLiveTargetMessage(msg) {
      const spec = this.normalizeLiveTargetSpec(msg);
      if (!spec) return;

      const next = {
        ...this.liveTarget,
        ...spec,
        position: spec.position ? { ...spec.position } : { ...this.liveTarget.position },
        rotation: spec.rotation ? { ...spec.rotation } : { ...(this.liveTarget.rotation || { x: 0, y: 0, z: 0 }) }
      };
      this.$set(this, 'liveTarget', next);
      if (!next.enabled) {
        this.disposeLiveTargetMesh();
        return;
      }
      this.ensureLiveTargetMesh();
      this.updateLiveTargetTransform();
      if (this.renderer && this.scene && this.camera) {
        this.renderer.render(this.scene, this.camera);
      }
    },

    onLiveTargetEnabledChange(value) {
      this.$set(this.liveTarget, 'enabled', value === true);
      this.$set(this.liveTarget, 'streamControlled', false);
      if (this.liveTarget.enabled) {
        this.ensureLiveTargetMesh();
        this.updateLiveTargetTransform();
      } else {
        this.disposeLiveTargetMesh();
      }
      if (this.renderer && this.scene && this.camera) {
        this.renderer.render(this.scene, this.camera);
      }
    },

    onLiveTargetObjectTypeChange() {
      this.$set(this.liveTarget, 'streamControlled', false);
      this.rebuildLiveTargetMesh();
      this.updateLiveTargetTransform();
    },

    onLiveTargetSizeInput(value) {
      const size = Number(value);
      if (!Number.isFinite(size) || size <= 0) return;
      this.$set(this.liveTarget, 'size', Math.min(Math.max(size, 0.01), 5));
      this.$set(this.liveTarget, 'streamControlled', false);
      this.rebuildLiveTargetMesh();
      this.updateLiveTargetTransform();
    },

    onLiveTargetPositionInput(axis, value) {
      if (!['x', 'y', 'z'].includes(axis)) return;
      const numeric = Number(value);
      if (!Number.isFinite(numeric)) return;
      this.$set(this.liveTarget.position, axis, numeric);
      this.$set(this.liveTarget, 'streamControlled', false);
      this.updateLiveTargetTransform();
    },

    onLiveTargetRotationInput(axis, value) {
      if (!['x', 'y', 'z'].includes(axis)) return;
      const numeric = Number(value);
      if (!Number.isFinite(numeric)) return;
      if (!this.liveTarget.rotation) {
        this.$set(this.liveTarget, 'rotation', { x: 0, y: 0, z: 0 });
      }
      this.$set(this.liveTarget.rotation, axis, numeric);
      this.$set(this.liveTarget, 'streamControlled', false);
      this.updateLiveTargetTransform();
    },

    buildLiveTargetGeometry() {
      const size = Math.min(Math.max(Number(this.liveTarget.size) || 0.15, 0.01), 5);
      switch (this.liveTarget.objectType) {
        case 'box':
          return new THREE.BoxGeometry(size, size, size);
        case 'cylinder':
          return new THREE.CylinderGeometry(size * 0.5, size * 0.5, size, 32);
        case 'ring':
          return new THREE.TorusGeometry(size * 0.5, size * 0.06, 12, 48);
        case 'sphere':
        default:
          return new THREE.SphereGeometry(size * 0.5, 32, 16);
      }
    },

    ensureLiveTargetMesh() {
      if (!this.scene || !this.liveTarget.enabled) return null;
      if (this.liveTargetMesh && this.liveTargetMesh.userData.objectType === this.liveTarget.objectType) {
        return this.liveTargetMesh;
      }
      this.rebuildLiveTargetMesh();
      return this.liveTargetMesh;
    },

    rebuildLiveTargetMesh() {
      if (!this.scene || !this.liveTarget.enabled) return;
      const previous = this.liveTargetMesh;
      const material = previous && previous.material
        ? previous.material
        : new THREE.MeshPhongMaterial({
            color: new THREE.Color(this.liveTarget.color || '#ff3b30'),
            emissive: new THREE.Color(0x330000),
            transparent: true,
            opacity: this.liveTarget.opacity ?? 0.9,
            shininess: 60,
            side: THREE.DoubleSide
          });
      if (previous) {
        if (previous.parent) previous.parent.remove(previous);
        if (previous.geometry) previous.geometry.dispose();
      }

      const mesh = new THREE.Mesh(this.buildLiveTargetGeometry(), material);
      mesh.name = 'liveTarget';
      mesh.userData.objectType = this.liveTarget.objectType;
      mesh.castShadow = true;
      mesh.receiveShadow = false;
      mesh.frustumCulled = false;
      this.liveTargetMesh = mesh;
      this.scene.add(mesh);
      this.updateLiveTargetMaterial();
    },

    updateLiveTargetMaterial() {
      if (!this.liveTargetMesh || !this.liveTargetMesh.material) return;
      try {
        this.liveTargetMesh.material.color.set(this.liveTarget.color || '#ff3b30');
      } catch (e) {
        this.liveTargetMesh.material.color.set('#ff3b30');
      }
      this.liveTargetMesh.material.opacity = this.liveTarget.opacity ?? 0.9;
      this.liveTargetMesh.material.transparent = this.liveTargetMesh.material.opacity < 1;
      this.liveTargetMesh.material.needsUpdate = true;
    },

    updateLiveTargetTransform() {
      if (!this.liveMode || !this.liveTarget.enabled) return;
      const mesh = this.ensureLiveTargetMesh();
      if (!mesh) return;

      this.updateLiveTargetMaterial();
      const pos = this.liveTarget.position || { x: 0, y: 0, z: 0 };
      mesh.position.set(
        Number(pos.x) || 0,
        Number(pos.y) || 0,
        Number(pos.z) || 0
      );
      const rot = this.liveTarget.rotation || { x: 0, y: 0, z: 0 };
      mesh.rotation.set(
        THREE.Math.degToRad(Number(rot.x) || 0),
        THREE.Math.degToRad(Number(rot.y) || 0),
        THREE.Math.degToRad(Number(rot.z) || 0)
      );
      mesh.visible = true;
      this.updateLiveTargetContact();
    },

    liveTargetPatientSubjectId() {
      const ids = this.liveSubjectIds || [];
      const preferred = this.liveTarget.subjectId;
      if (preferred && !/reference|ghost/i.test(String(preferred))) return preferred;
      return ids.find((id) => !/reference|ghost/i.test(String(id))) || ids[0] || null;
    },

    isLiveHandContactBody(name) {
      const n = String(name || '').toLowerCase();
      return /hand|finger|thumb|phalan|metacarp|carpal|wrist|ulna|radius/.test(n);
    },

    liveHandTouchesTarget() {
      const target = this.liveTargetMesh;
      if (!target) return false;
      const center = target.getWorldPosition(new THREE.Vector3());
      const radius = Math.max(0.005, (Number(this.liveTarget.size) || 0.12) * 0.5);
      const subjectId = this.liveTargetPatientSubjectId();
      const animIdx = subjectId != null ? this.liveAnimationIndices[subjectId] : undefined;
      const anim = animIdx !== undefined ? this.animations[animIdx] : null;
      const bodies = anim && anim.data ? anim.data.bodies : null;
      if (!bodies) return false;

      const box = new THREE.Box3();
      const closest = new THREE.Vector3();
      const handCenters = [];
      const forearmCenters = [];
      let meshHit = false;

      Object.keys(bodies).forEach((bodyName) => {
        if (!this.isLiveHandContactBody(bodyName)) return;
        const geoms = bodies[bodyName].attachedGeometries || [];
        const keys = geoms.length
          ? geoms.map((geom) => `anim${animIdx}_${bodyName}${geom}`)
          : [`anim${animIdx}_${bodyName}`];
        keys.forEach((meshKey) => {
          const bodyMesh = this.meshes[meshKey];
          if (!bodyMesh || bodyMesh.visible === false) return;
          bodyMesh.updateWorldMatrix(true, false);
          box.setFromObject(bodyMesh);
          if (box.isEmpty()) return;
          box.clampPoint(center, closest);
          if (closest.distanceTo(center) <= radius) {
            meshHit = true;
          }
          const mid = box.getCenter(new THREE.Vector3());
          if (/hand|finger|thumb|phalan|metacarp|carpal|wrist/.test(bodyName.toLowerCase())) {
            handCenters.push(mid);
          } else {
            forearmCenters.push(mid);
          }
        });
      });

      if (meshHit) return true;

      // The OpenSim hand mesh is often just the palm. A point a finger's
      // length past it along the forearm->hand axis is where the fingertips
      // actually are on screen.
      if (handCenters.length && forearmCenters.length) {
        const hand = handCenters[handCenters.length - 1];
        const forearm = forearmCenters[0];
        const along = hand.clone().sub(forearm);
        if (along.lengthSq() > 1e-8) {
          along.normalize();
          for (const extra of [0.06, 0.10, 0.14]) {
            if (hand.clone().addScaledVector(along, extra).distanceTo(center) <= radius) {
              return true;
            }
          }
        }
      } else if (handCenters.length) {
        const hand = handCenters[handCenters.length - 1];
        if (hand.distanceTo(center) <= radius + 0.10) return true;
      }

      return false;
    },

    showLiveTargetSuccess() {
      const already = this.liveNotifications.some(
        (n) => n.level === 'success' && String(n.message || '').toLowerCase().includes('success')
      );
      if (!already) {
        this.addLiveNotification('Success!', 'success', 5000);
      }
      this.playLiveSound('success');
    },

    updateLiveTargetContact() {
      if (!this.liveMode || !this.liveTarget.enabled || !this.liveTargetMesh) return;
      const hitting = this.liveHandTouchesTarget();
      if (hitting === this.liveTargetHit) return;
      this.liveTargetHit = hitting;
      if (hitting) {
        if (!this.liveTargetRestColor) {
          this.liveTargetRestColor = this.liveTarget.color || '#F97316';
        }
        this.$set(this.liveTarget, 'color', '#22C55E');
        this.updateLiveTargetMaterial();
        this.showLiveTargetSuccess();
      } else if (this.liveTargetRestColor) {
        this.$set(this.liveTarget, 'color', this.liveTargetRestColor);
        this.updateLiveTargetMaterial();
      }
    },

    isCameraOnlyLiveInit(msg) {
      if (!msg || typeof msg !== 'object') return false;
      const hasCamera = !!msg.camera || !!msg.panels;
      if (!hasCamera) return false;

      const hasSubjects = Array.isArray(msg.subjects) && msg.subjects.length > 0;
      const hasBodies = msg.bodies && typeof msg.bodies === 'object' && Object.keys(msg.bodies).length > 0;
      const hasSmplSubjects = Array.isArray(msg.smplSubjects) && msg.smplSubjects.length > 0;
      const hasMhrSubjects = Array.isArray(msg.mhrSubjects) && msg.mhrSubjects.length > 0;
      return !hasSubjects && !hasBodies && !hasSmplSubjects && !hasMhrSubjects;
    },

    liveHasRenderableOpenSim() {
      return Object.values(this.liveAnimationIndices).some((animIdx) => {
        const anim = this.animations[animIdx];
        if (!anim || !anim.data || !anim.data.bodies) return false;
        return Object.keys(anim.data.bodies).length > 0;
      });
    },

    // Normalize a live camera WebSocket payload into a single spec understood by
    // applyLiveCamera (string preset, {view}, {position}, or {panels: [...]}).
    normalizeLiveCameraMessage(msg) {
      if (msg == null) return null;
      if (typeof msg === 'string') return msg;
      if (typeof msg !== 'object') return msg;

      if (Array.isArray(msg.panels) || (msg.panels && typeof msg.panels === 'object')) {
        return {
          splitViewCount: msg.splitViewCount,
          panels: msg.panels,
        };
      }

      if (msg.camera !== undefined) {
        const c = msg.camera;
        if (c && typeof c === 'object' && (Array.isArray(c.panels) || c.panels)) {
          return {
            splitViewCount: c.splitViewCount ?? msg.splitViewCount,
            panels: c.panels,
          };
        }
        return c;
      }

      if (msg.view || msg.position || msg.mirror !== undefined) return msg;
      return null;
    },

    handleLiveCameraUpdate(msg) {
      const spec = this.normalizeLiveCameraMessage(msg);
      if (spec == null) return;

      this.applyLiveCamera(spec);

      const hasLiveSubjects = Object.keys(this.liveAnimationIndices).length > 0;
      const isMultiPanel = spec && typeof spec === 'object' && spec.panels;
      const hasExplicitTarget = !isMultiPanel
        && typeof spec === 'object'
        && Array.isArray(spec.target)
        && spec.target.length === 3;

      if (this.liveMode && hasLiveSubjects && this.liveCameraCentered && !hasExplicitTarget && !isMultiPanel) {
        this.centerCameraOnLiveSubject();
      }
    },

    async handleLiveInit(msg) {
      console.log('[live] init', msg);

      this.liveMode = true;
      await this.$nextTick();

      this.liveBodyStyle = {};
      this.liveBodyStyleDirty = false;
      this.resetPanelMirrors(this.$route && this.$route.query && this.$route.query.mirror === 'true');
      this.liveAnimationIndices = {};
      this.removeLiveSmplSequences();
      this.removeLiveMhrSequences();
      this.resetLiveTargetState({ preserveManual: true });
      this.resetLiveCaptureCamera();
      this.liveSubjectVisibility = {};
      this.liveSubjectIds = [];
      this.liveCameraCentered = false;
      this.livePrevKeyframeArrivalPerf = null;
      this.liveLastKeyframeArrivalPerf = null;
      this.liveLastVisualUpdatePerf = null;
      this.liveObservedHz = null;
      this.liveNominalHz = null;
      this.liveCaptureToScreenLowerBoundMs = null;
      this.livePhoneCaptureDeliveryMs = null;
      this.livePhoneServerHoldMs = null;
      this.liveHostFrameLatencyMs = null;
      this.liveHostProcessingLatencyMs = null;
      this.liveTransportLatencyMs = null;
      this.liveBrowserQueueLatencyMs = null;
      this.livePendingLatencySample = null;
      this._liveFloat32MismatchLogged = false;

      if (msg.repetition) {
        this.showLiveRepetition(msg);
      } else {
        this.hideLiveRepetition();
      }

      // Global body style fallback (single-subject legacy or applied to all subjects)
      const globalBodyStyle = msg.bodyStyle && typeof msg.bodyStyle === 'object' ? msg.bodyStyle : null;

      const smplSubjects = Array.isArray(msg.smplSubjects) ? msg.smplSubjects : [];
      const hasSmplInit = smplSubjects.length > 0;
      const mhrSubjects = Array.isArray(msg.mhrSubjects) ? msg.mhrSubjects : [];
      const hasMhrInit = mhrSubjects.length > 0;

      // Support multi-subject (subjects array) or single-subject (flat bodies).
      // SMPL/MHR-only inits must not create an empty OpenSim subject (breaks camera + frame routing).
      let subjects = Array.isArray(msg.subjects) && msg.subjects.length > 0
        ? msg.subjects
        : [];
      if (subjects.length === 0) {
        const flatBodies = msg.bodies && typeof msg.bodies === 'object' ? msg.bodies : {};
        if (Object.keys(flatBodies).length > 0) {
          subjects = [{ id: '__default__', bodies: flatBodies }];
        } else if (!hasSmplInit && !hasMhrInit) {
          subjects = [{ id: '__default__', bodies: {} }];
        }
      }

      if (subjects.length === 0 && (hasSmplInit || hasMhrInit)) {
        await this.ensureSceneReady();
        if (this.scene) {
          this.clearScene();
        }
      }

      for (let si = 0; si < subjects.length; si++) {
        const subject = subjects[si];

        // Per-subject bodyStyle takes priority; fall back to global bodyStyle
        const subjectStyle = subject.bodyStyle && typeof subject.bodyStyle === 'object'
          ? subject.bodyStyle
          : globalBodyStyle;
        if (subjectStyle && Object.keys(subjectStyle).length > 0) {
          this.liveBodyStyle[subject.id] = subjectStyle;
          this.liveBodyStyleDirty = true;
        }
        const baseJson = {
          time: [0],
          bodies: {}
        };

        Object.entries(subject.bodies || {}).forEach(([name, bd]) => {
          baseJson.bodies[name] = {
            attachedGeometries: bd.attachedGeometries || [],
            scaleFactors: bd.scaleFactors || [1.0, 1.0, 1.0],
            rotation: [[0, 0, 0]],
            translation: [[0, 0, 0]]
          };
        });

        // Only clear the scene on the first subject; subsequent subjects append their meshes.
        // Pass subject.model (folder_name) so the correct geometry set is loaded.
        await this.loadJsonData(baseJson, subject.model || null, si > 0);

        const liveIndex = this.animations.length - 1;
        if (liveIndex < 0) {
          console.error('[live] No animation created for subject', subject.id);
          continue;
        }

        this.liveAnimationIndices[subject.id] = liveIndex;
        this.liveSubjectIds.push(subject.id);
        this.$set(this.liveSubjectVisibility, subject.id, true);
        const anim = this.animations[liveIndex];

        anim.data.time = [];
        Object.values(anim.data.bodies).forEach((bd) => {
          bd.rotation = [];
          bd.translation = [];
        });
      }

      for (const smplMeta of smplSubjects) {
        await this.createLiveSmplSequence(smplMeta);
      }

      for (const mhrMeta of mhrSubjects) {
        await this.createLiveMhrSequence(mhrMeta);
      }

      if (Object.keys(this.liveMhrIndices).length > 0) {
        const firstMhrId = Object.values(this.liveMhrIndices)[0];
        const liveMhrSeq = this.mhrSequences.find((seq) => seq.id === firstMhrId);
        if (liveMhrSeq) {
          updateMhrSequenceFrame(liveMhrSeq, 0, true);
          if (liveMhrSeq.mesh && Object.keys(this.liveSmplIndices).length === 0) {
            this.centerCameraOnMhrSequence(liveMhrSeq);
            this.liveCameraCentered = true;
          }
        }
      }

      if (Object.keys(this.liveSmplIndices).length > 0) {
        const firstSmplId = Object.values(this.liveSmplIndices)[0];
        const liveSeq = this.smplSequences.find((seq) => seq.id === firstSmplId);
        if (liveSeq) {
          this.updateSmplSequenceFrame(liveSeq, 0, true);
          if (liveSeq.mesh) {
            this.centerCameraOnSmplSequence(liveSeq);
            this.liveCameraCentered = true;
          }
        }
      }

      await this.$nextTick();
      this.attachMocapResizeObserver();
      this.onResize();

      if (typeof msg.frameRate === 'number' && msg.frameRate > 0) {
        this.frameRate = msg.frameRate;
        this.liveNominalHz = msg.frameRate;
      }

      // Use the first subject's time array as the master frames reference
      const firstIdx = Object.values(this.liveAnimationIndices)[0];
      if (firstIdx !== undefined) {
        this.frames = this.animations[firstIdx].data.time;
      }
      this.frame = 0;
      this.playing = false;
      this.updateDisplayedTime();

      this.applyLiveBodyStyle({ render: false });
      this.handleLiveCameraUpdate(msg);
      if (msg.captureCamera !== undefined) this.handleLiveCaptureCamera(msg.captureCamera);
      if (msg.cameraPreview) this.handleLiveCameraPreview(msg.cameraPreview);
      if (msg.target !== undefined) {
        this.handleLiveTargetMessage({ target: msg.target });
      } else if (this.liveTarget.enabled) {
        this.ensureLiveTargetMesh();
        this.updateLiveTargetTransform();
      }

      if (
        Object.keys(this.liveAnimationIndices).length > 0 ||
        Object.keys(this.liveSmplIndices).length > 0 ||
        Object.keys(this.liveMhrIndices).length > 0
      ) {
        this.togglePlay(true);
      }
    },

    // Apply one camera spec to a specific split-view panel (0 = primary).
    //
    // Supports optional fields in any spec object:
    //   - "up": [x, y, z]  controls the camera's up vector (screen top direction).
    //   - "mirror": true   horizontally mirrors this panel's rendered image (ideal
    //                      for live front-facing biofeedback while leaving back /
    //                      top-down panels unmirrored).
    //
    //   {"view": "anterior", "mirror": true}                     → mirrored front view
    //   {"view": "superior", "up": [1, 0, 0]}                    → top-down, +X faces screen top
    //   {"position": [0,5,0], "target": [0,1,0], "up": [1, 0, 0]} → same via explicit pos
    applyPanelCameraSpec(panelIndex, spec, { bootstrapLiveDefault = false } = {}) {
      const cam = this._getPanelCamera(panelIndex);
      const ctrls = this._getPanelControls(panelIndex);
      if (!cam || !ctrls) return false;

      const isMirrorOnly =
        spec !== null &&
        typeof spec === 'object' &&
        !Array.isArray(spec) &&
        Object.prototype.hasOwnProperty.call(spec, 'mirror') &&
        !spec.view &&
        !(Array.isArray(spec.position) && spec.position.length >= 3);

      if (bootstrapLiveDefault && !isMirrorOnly) {
        ctrls.target.set(0, 1, 0);
        cam.position.set(1.8, 2.4, -1.3);
        ctrls.update();
      }

      if (spec == null) return true;

      // Optional "up" override that can be attached to any spec type.
      const upOverride =
        spec !== null &&
        typeof spec === 'object' &&
        !Array.isArray(spec) &&
        Array.isArray(spec.up) &&
        spec.up.length >= 3
          ? spec.up
          : null;

      if (typeof spec === 'string') {
        this.setPanelMirrored(panelIndex, false);
        if (panelIndex === 0) this.setCameraView(spec);
        else this.onPanelSetView(panelIndex, spec);
        if (upOverride) {
          cam.up.set(upOverride[0], upOverride[1], upOverride[2]);
          ctrls.update();
        }
        return true;
      }

      if (typeof spec === 'object') {
        const hasMirror = Object.prototype.hasOwnProperty.call(spec, 'mirror');

        if (spec.view) {
          this.setPanelMirrored(panelIndex, hasMirror ? Boolean(spec.mirror) : false);
          if (panelIndex === 0) this.setCameraView(spec.view);
          else this.onPanelSetView(panelIndex, spec.view);
          if (upOverride) {
            cam.up.set(upOverride[0], upOverride[1], upOverride[2]);
            ctrls.update();
          }
          return true;
        }
        if (Array.isArray(spec.position) && spec.position.length >= 3) {
          this.setPanelMirrored(panelIndex, hasMirror ? Boolean(spec.mirror) : false);
          const [px, py, pz] = spec.position;
          const [tx, ty, tz] = spec.target || [0, 1, 0];
          ctrls.target.set(tx, ty, tz);
          cam.position.set(px, py, pz);
          if (upOverride) {
            cam.up.set(upOverride[0], upOverride[1], upOverride[2]);
          }
          ctrls.update();
          return true;
        }
        if (hasMirror) {
          this.setPanelMirrored(panelIndex, Boolean(spec.mirror));
          return true;
        }
      }

      console.warn('[live] Unrecognized camera spec for panel', panelIndex, spec);
      return false;
    },

    applyLiveCamera(camera) {
      if (!this.camera || !this.controls) return;

      const hasPanels = camera
        && typeof camera === 'object'
        && camera.panels
        && (Array.isArray(camera.panels) || typeof camera.panels === 'object');

      if (hasPanels) {
        const rawPanels = camera.panels;
        const panelSpecs = Array.isArray(rawPanels)
          ? rawPanels
          : Object.keys(rawPanels)
              .sort((a, b) => Number(a) - Number(b))
              .map((key) => rawPanels[key]);

        const inferredCount = panelSpecs.length;
        const targetCount = Math.max(
          1,
          Math.min(4, Math.floor(camera.splitViewCount ?? inferredCount))
        );

        if (this.splitViewCount !== targetCount) {
          this.setSplitViewCount(targetCount);
        }

        for (let i = targetCount; i < 4; i++) {
          this.setPanelMirrored(i, false);
        }

        panelSpecs.forEach((spec, index) => {
          if (index >= targetCount) return;
          this.applyPanelCameraSpec(index, spec, { bootstrapLiveDefault: index === 0 });
        });
      } else {
        this.applyPanelCameraSpec(0, camera, { bootstrapLiveDefault: true });
      }

      if (this.renderer && this.scene) {
        this.renderer.render(this.scene, this.camera);
      }
    },

    handleLiveFrame(msg) {
      if (msg.captureCamera !== undefined) this.handleLiveCaptureCamera(msg.captureCamera);
      if (msg.cameraPreview) this.handleLiveCameraPreview(msg.cameraPreview);
      const hasLiveOpenSim = this.liveHasRenderableOpenSim();
      const hasLiveSmpl = Object.keys(this.liveSmplIndices).length > 0;
      const hasLiveMhr = Object.keys(this.liveMhrIndices).length > 0;
      if (!hasLiveOpenSim && !hasLiveSmpl && !hasLiveMhr) {
        console.warn('[live] Frame received before init; ignoring');
        return;
      }

      const streams = msg.streams && typeof msg.streams === 'object' ? msg.streams : {};
      if (msg.target !== undefined) {
        this.handleLiveTargetMessage({ target: msg.target });
      }

      // Backward-compat: flat msg.time/msg.bodies with no streams dict (single-subject servers)
      if (Object.keys(streams).length === 0 && (msg.time !== undefined || msg.bodies !== undefined)) {
        const fallbackId = Object.keys(this.liveAnimationIndices)[0];
        if (fallbackId) {
          streams[fallbackId] = { time: msg.time, bodies: msg.bodies || {} };
        }
      }

      // Update each subject's animation data
      let masterData = null;
      Object.entries(streams).forEach(([subjectId, streamData]) => {
        const animIdx = this.liveAnimationIndices[subjectId];
        if (animIdx === undefined) return;

        const anim = this.animations[animIdx];
        if (!anim) return;

        const data = anim.data;
        if (streamData && streamData.target !== undefined) {
          const target = streamData.target && typeof streamData.target === 'object'
            ? { ...streamData.target, subjectId: streamData.target.subjectId || streamData.target.subject_id || subjectId }
            : streamData.target;
          this.handleLiveTargetMessage({ target });
        }
        const t = typeof streamData.time === 'number'
          ? streamData.time
          : (data.time.length > 0 ? data.time[data.time.length - 1] : 0);
        data.time.push(t);

        Object.entries(streamData.bodies || {}).forEach(([name, bodyMsg]) => {
          if (!data.bodies[name]) return;
          const bd = data.bodies[name];
          const rot = Array.isArray(bodyMsg.rotation) ? bodyMsg.rotation : [0, 0, 0];
          const trn = Array.isArray(bodyMsg.translation) ? bodyMsg.translation : [0, 0, 0];
          bd.rotation.push(rot);
          bd.translation.push(trn);
        });

        // If any body was absent from this frame message, repeat its last known pose so all
        // body arrays stay the same length as the time array (avoids "Missing translation" errors).
        const expectedLen = data.time.length;
        Object.values(data.bodies).forEach((bd) => {
          if (bd.rotation.length < expectedLen) {
            bd.rotation.push(bd.rotation.length > 0 ? bd.rotation[bd.rotation.length - 1] : [0, 0, 0]);
          }
          if (bd.translation.length < expectedLen) {
            bd.translation.push(bd.translation.length > 0 ? bd.translation[bd.translation.length - 1] : [0, 0, 0]);
          }
        });

        // Trim old frames in live mode to keep only the last `maxLiveFrames`.
        if (this.maxLiveFrames && data.time.length > this.maxLiveFrames) {
          const excess = data.time.length - this.maxLiveFrames;
          data.time.splice(0, excess);
          Object.values(data.bodies).forEach((bd) => {
            if (Array.isArray(bd.rotation) && bd.rotation.length > excess) {
              bd.rotation.splice(0, excess);
            }
            if (Array.isArray(bd.translation) && bd.translation.length > excess) {
              bd.translation.splice(0, excess);
            }
          });
        }

        // First subject acts as the master for frame index / time reference
        if (masterData === null) {
          masterData = data;
        }
      });

      const smplStreams = msg.smplStreams && typeof msg.smplStreams === 'object'
        ? msg.smplStreams
        : {};
      let smplMasterTime = null;
      Object.entries(smplStreams).forEach(([subjectId, streamData]) => {
        const sequenceId = this.liveSmplIndices[subjectId];
        if (sequenceId === undefined) return;
        const sequence = this.smplSequences.find((seq) => seq.id === sequenceId);
        if (!sequence) return;
        if (streamData && streamData.target !== undefined) {
          const target = streamData.target && typeof streamData.target === 'object'
            ? { ...streamData.target, subjectId: streamData.target.subjectId || streamData.target.subject_id || subjectId }
            : streamData.target;
          this.handleLiveTargetMessage({ target });
        }
        if (this.appendLiveSmplFrame(sequence, streamData)) {
          if (smplMasterTime === null && sequence.time.length > 0) {
            smplMasterTime = sequence.time;
          }
        }
      });

      const mhrStreams = msg.mhrStreams && typeof msg.mhrStreams === 'object'
        ? msg.mhrStreams
        : {};
      let mhrMasterTime = null;
      Object.entries(mhrStreams).forEach(([subjectId, streamData]) => {
        const sequenceId = this.liveMhrIndices[subjectId];
        if (sequenceId === undefined) return;
        const sequence = this.mhrSequences.find((seq) => seq.id === sequenceId);
        if (!sequence) return;
        if (streamData && streamData.target !== undefined) {
          const target = streamData.target && typeof streamData.target === 'object'
            ? { ...streamData.target, subjectId: streamData.target.subjectId || streamData.target.subject_id || subjectId }
            : streamData.target;
          this.handleLiveTargetMessage({ target });
        }
        if (this.appendLiveMhrFrame(sequence, streamData)) {
          if (mhrMasterTime === null && sequence.time.length > 0) {
            mhrMasterTime = sequence.time;
          }
        }
      });

      // If playback is paused, buffer frames but don't update the visible pose yet.
      if (!this.playing) {
        return;
      }

      if (!masterData && !smplMasterTime && !mhrMasterTime) {
        return;
      }

      if (masterData) {
      this.frames = masterData.time;
      this.frame = this.frames.length - 1;
      this.updateDisplayedTime();
      } else if (smplMasterTime) {
        this.frames = smplMasterTime;
        this.frame = this.frames.length - 1;
        this.updateDisplayedTime();
      } else if (mhrMasterTime) {
        this.frames = mhrMasterTime;
        this.frame = this.frames.length - 1;
        this.updateDisplayedTime();
      }

      const now = performance.now();
      const masterTimeLen = masterData
        ? masterData.time.length
        : (smplMasterTime ? smplMasterTime.length : (mhrMasterTime ? mhrMasterTime.length : 0));
      if (masterTimeLen === 1) {
        this.livePrevKeyframeArrivalPerf = null;
        this.liveLastKeyframeArrivalPerf = now;
        this.liveObservedHz = null;
      } else {
        this.livePrevKeyframeArrivalPerf = this.liveLastKeyframeArrivalPerf;
        this.liveLastKeyframeArrivalPerf = now;
        const intervalMs = this.liveLastKeyframeArrivalPerf - this.livePrevKeyframeArrivalPerf;
        if (intervalMs > 0) {
          const instantHz = 1000 / intervalMs;
          this.liveObservedHz = Number.isFinite(this.liveObservedHz)
            ? (0.2 * instantHz) + (0.8 * this.liveObservedHz)
            : instantHz;
        }
      }

      const skipDiscreteOpenSim =
        masterData &&
        this.liveVisualInterpolation &&
        masterData.time.length >= 2;
      if (!skipDiscreteOpenSim) {
        if (masterData) {
          this.animateOneFrame();
        }
      } else {
        this.updateLiveInterpolatedMeshes();
      }
      if (smplMasterTime) {
        this.updateLiveSmplSequences();
      }
      if (mhrMasterTime) {
        this.updateLiveMhrSequences();
      }
      this.updateLiveTargetTransform();

      // On the very first rendered frame, re-center the camera on the subject's actual
      // position. The camera angle and distance set by applyLiveCamera are preserved;
      // only the look-at target shifts to where the subject really is.
      if (!this.liveCameraCentered) {
        this.liveCameraCentered = true;
        const liveSmplId = Object.values(this.liveSmplIndices)[0];
        const liveSeq = liveSmplId !== undefined
          ? this.smplSequences.find((seq) => seq.id === liveSmplId)
          : null;
        const liveMhrId = Object.values(this.liveMhrIndices)[0];
        const liveMhrSeq = liveMhrId !== undefined
          ? this.mhrSequences.find((seq) => seq.id === liveMhrId)
          : null;
        if (hasLiveSmpl && liveSeq && liveSeq.mesh && !hasLiveOpenSim) {
          this.centerCameraOnSmplSequence(liveSeq);
        } else if (hasLiveMhr && liveMhrSeq && liveMhrSeq.mesh && !hasLiveOpenSim && !hasLiveSmpl) {
          this.centerCameraOnMhrSequence(liveMhrSeq);
        } else if (hasLiveOpenSim) {
          this.centerCameraOnLiveSubject();
        } else if (liveSeq && liveSeq.mesh) {
          this.centerCameraOnSmplSequence(liveSeq);
        } else if (liveMhrSeq && liveMhrSeq.mesh) {
          this.centerCameraOnMhrSequence(liveMhrSeq);
        } else {
          this.centerCameraOnSubject();
        }
      }

      this.livePendingLatencySample = {
        hostReceiveWallTimeMs: Number(msg.hostReceiveWallTimeMs),
        serverWallTimeMs: Number(msg.serverWallTimeMs),
        browserReceivedPerfMs: Number(msg.browserReceivedPerfMs),
        captureDeliveryMs: Number(msg.captureDeliveryMs),
        phoneServerHoldMs: Number(msg.phoneServerHoldMs)
      };
    },

    applyLiveBodyStyle(options = {}) {
      if (Object.keys(this.liveAnimationIndices).length === 0) return;
      const shouldRender = options.render !== false;
      let changed = false;
      let pendingMeshes = false;
      Object.entries(this.liveAnimationIndices).forEach(([subjectId, liveIndex]) => {
        const bodyStyle = this.liveBodyStyle[subjectId];
        if (!bodyStyle || Object.keys(bodyStyle).length === 0) return;
        const anim = this.animations[liveIndex];
        if (!anim || !anim.data || !anim.data.bodies) return;
        const bodies = anim.data.bodies;
        Object.keys(bodies).forEach((bodyName) => {
          const style = bodyStyle[bodyName];
          if (!style) return;
          // Subject-level hide wins over per-body style (e.g. out-of-frame).
          const subjectVisible = this.liveSubjectVisibility[subjectId] !== false;
          const bodyVisible = subjectVisible && style.visible !== false;
          const bodyColorHex = style.color;
          // Per-geometry overrides: bodyStyle.thorax.geometries.ribcage_s.vtp = { visible, color }
          const geomOverrides = style.geometries && typeof style.geometries === 'object'
            ? style.geometries
            : null;
          (bodies[bodyName].attachedGeometries || []).forEach((geom) => {
            const meshKey = `anim${liveIndex}_${bodyName}${geom}`;
            const mesh = this.meshes[meshKey];
            if (!mesh) {
              pendingMeshes = true;
              return;
            }
            // Geometry-level override takes precedence over body-level style
            const geomStyle = geomOverrides && geomOverrides[geom] ? geomOverrides[geom] : null;
            const visible = geomStyle ? geomStyle.visible !== false : bodyVisible;
            const colorHex = geomStyle && geomStyle.color ? geomStyle.color : bodyColorHex;
            const bodyOpacity = style.opacity !== undefined ? style.opacity : null;
            const opacityVal = geomStyle && geomStyle.opacity !== undefined ? geomStyle.opacity : bodyOpacity;
            if (mesh.visible !== visible) {
              mesh.visible = visible;
              changed = true;
            }
            if (colorHex && typeof colorHex === 'string') {
              try {
                if (mesh.userData.appliedColorHex !== colorHex) {
                  const threeColor = new THREE.Color(colorHex);
                  this.forEachMeshMaterial(mesh, (material) => {
                    material.color.copy(threeColor);
                    if (material.needsUpdate !== undefined) material.needsUpdate = true;
                  });
                  mesh.userData.appliedColorHex = colorHex;
                  changed = true;
                }
              } catch (e) {
                console.warn('[live] Invalid bodyStyle color for', bodyName, geom, colorHex, e);
              }
            }
            if (opacityVal !== null && typeof opacityVal === 'number') {
              changed = this.applyOpacityToMesh(mesh, opacityVal) || changed;
              if (this.meshOpacities[meshKey] !== opacityVal) {
                this.$set(this.meshOpacities, meshKey, opacityVal);
              }
            }
          });
        });
      });
      this.liveBodyStyleDirty = pendingMeshes;
      if (changed && shouldRender && this.renderer && this.scene && this.camera) {
        this.renderer.render(this.scene, this.camera);
      }
    },

    centerCameraOnLiveSubject() {
      if (!this.scene || !this.camera || !this.controls) return;

      const firstIdx = Object.values(this.liveAnimationIndices)[0];
      if (firstIdx === undefined) { this.centerCameraOnSubject(); return; }

      const anim = this.animations[firstIdx];
      if (!anim || !anim.data) { this.centerCameraOnSubject(); return; }

      const bodies = anim.data.bodies;
      const f = this.frame;

      const anchorNames = ['pelvis', 'femur_r', 'femur_l', 'torso', 'thorax', 'humerus_r', 'humerus_l'];
      let anchorPos = null;
      for (const name of anchorNames) {
        const bd = bodies[name];
        if (bd && Array.isArray(bd.translation) && bd.translation[f]) {
          anchorPos = new THREE.Vector3(
            bd.translation[f][0] + anim.offset.x,
            bd.translation[f][1] + anim.offset.y,
            bd.translation[f][2] + anim.offset.z,
          );
          break;
        }
      }

      if (!anchorPos) { this.centerCameraOnSubject(); return; }

      // Offset 40 cm above the pelvis/anchor to center view on the torso
      const targetPosition = anchorPos.clone().add(new THREE.Vector3(0, 0.4, 0));

      // Preserve the camera angle and distance set by applyLiveCamera
      const offset = new THREE.Vector3().copy(this.camera.position).sub(this.controls.target);
      if (offset.length() < 1.0) offset.normalize().multiplyScalar(1.0);

      this.controls.target.copy(targetPosition);
      this.camera.position.copy(targetPosition.clone().add(offset));
      this.controls.update();

      if (this.renderer) this.renderer.render(this.scene, this.camera);
    },

  },
}
