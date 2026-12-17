import * as THREE from 'three'
import * as THREE_OC from '@/orbitControls'
import {
  buildPose,
  getPelvisPose,
  followSubjectHorizontally,
  snapFollowToSubject,
} from '@/util/cameraViews.js'

export default {
  methods: {
    getFollowPelvisPose(frameIndex) {
      const requestedFrame = frameIndex != null ? frameIndex : this.frame;

      if (this.animations.length > 0) {
        const clampedIndex = Math.min(
          Math.max(0, Number.isInteger(this.followAnimationIndex) ? this.followAnimationIndex : 0),
          this.animations.length - 1
        );
        const animation = this.animations[clampedIndex];
        if (animation && animation.data && animation.data.bodies) {
          // In live mode with visual interpolation, read the live interpolated pelvis mesh when present
          if (this.liveMode && this.liveVisualInterpolation && this.meshes) {
            const preferredBodies = ['pelvis', 'torso', 'body'];
            for (const bodyName of preferredBodies) {
              const body = animation.data.bodies[bodyName];
              const geoms = body && Array.isArray(body.attachedGeometries) ? body.attachedGeometries : [];
              for (const geom of geoms) {
                const mesh = this.meshes[`anim${clampedIndex}_${bodyName}${geom}`];
                if (mesh && mesh.position) {
                  return buildPose(mesh.position.clone(), mesh.quaternion ? mesh.quaternion.clone() : new THREE.Quaternion());
                }
              }
            }
          }

          const totalFrames = Array.isArray(this.frames) && this.frames.length > 0
            ? this.frames.length
            : (Array.isArray(animation.data.time) ? animation.data.time.length : 0);
          const speedMultiplier = animation.speedMultiplier || 1.0;
          const animFrame = this.liveMode
            ? Math.max(0, (Array.isArray(animation.data.time) ? animation.data.time.length : 1) - 1)
            : (speedMultiplier !== 1.0 && totalFrames > 0
              ? Math.floor(requestedFrame * speedMultiplier) % totalFrames
              : requestedFrame);

          const pose = getPelvisPose(animation.data, animFrame, totalFrames, {
            offset: animation.offset,
            rotation: animation.rotation
          });
          if (pose) {
            return pose;
          }
        }
      }

      // Fallback: SMPL root joint (index 0 = pelvis) or SMPL mesh center
      if (this.smplSequences.length > 0) {
        const seq = this.smplSequences.find((s) => s && (s.joints || s.mesh)) || this.smplSequences[0];
        if (seq) {
          if (seq.joints && seq.jointCount > 0) {
            const jointStride = seq.jointStride || (seq.jointCount * 3);
            const totalFrames = jointStride > 0 ? Math.floor(seq.joints.length / jointStride) : 0;
            if (totalFrames > 0) {
              const speedMultiplier = seq.speedMultiplier || 1.0;
              const scaledFrame = speedMultiplier !== 1.0 && seq.playable !== false
                ? Math.floor(requestedFrame * speedMultiplier) % totalFrames
                : requestedFrame;
              const clampedFrame = Math.min(Math.max(0, scaledFrame), totalFrames - 1);
              const start = clampedFrame * jointStride;
              if (start + 2 < seq.joints.length) {
                const pos = new THREE.Vector3(
                  seq.joints[start],
                  seq.joints[start + 1],
                  seq.joints[start + 2]
                );
                const quat = new THREE.Quaternion();
                if (seq.rotation) {
                  quat.setFromEuler(seq.rotation);
                  pos.applyQuaternion(quat);
                }
                if (seq.offset) {
                  pos.x += seq.offset.x || 0;
                  pos.y += seq.offset.y || 0;
                  pos.z += seq.offset.z || 0;
                }
                return buildPose(pos, quat);
              }
            }
          }
          if (seq.mesh) {
            const box = new THREE.Box3().setFromObject(seq.mesh);
            if (!box.isEmpty()) {
              const center = new THREE.Vector3();
              box.getCenter(center);
              return buildPose(center);
            }
          }
        }
      }

      // Fallback: MHR mesh center
      if (this.mhrSequences.length > 0) {
        const seq = this.mhrSequences.find((s) => s && s.mesh) || this.mhrSequences[0];
        if (seq && seq.mesh) {
          const box = new THREE.Box3().setFromObject(seq.mesh);
          if (!box.isEmpty()) {
            const center = new THREE.Vector3();
            box.getCenter(center);
            return buildPose(center);
          }
        }
      }

      return null;
    },

    setFollowSubject(enabled) {
      this.followSubject = !!enabled;
      if (this.followSubject) {
        this.lockFollowTransform(this.frame);
        this.updateFollowCamera(this.frame);
        if (this.renderer && this.scene && this.camera) {
          this.updateVideoPlaneTransform();
          this.renderer.render(this.scene, this.camera);
        }
      } else {
        this.followSmoothedLookAt = null;
      }
    },

    setFollowAnimationIndex(index) {
      const numericIndex = Number(index);
      this.followAnimationIndex = Number.isInteger(numericIndex) && numericIndex >= 0 ? numericIndex : 0;
      if (this.followSubject) {
        this.lockFollowTransform(this.frame);
        if (this.renderer && this.scene && this.camera) {
          this.updateVideoPlaneTransform();
          this.renderer.render(this.scene, this.camera);
        }
      } else {
        this.followSmoothedLookAt = null;
      }
    },

    lockFollowTransform(frameIndex = null) {
      const pose = this.getFollowPelvisPose(frameIndex != null ? frameIndex : this.frame);
      if (!pose) {
        this.followSmoothedLookAt = null;
        return;
      }
      this.followSmoothedLookAt = snapFollowToSubject(this.camera, this.controls, pose);
      if (Array.isArray(this.auxCameras)) {
        for (let i = 0; i < this.auxCameras.length; i++) {
          const auxCam = this.auxCameras[i];
          const auxCtrl = this.auxControls[i];
          if (auxCam && auxCtrl) {
            snapFollowToSubject(auxCam, auxCtrl, pose);
          }
        }
      }
    },

    syncFollowCameraOnJump(frameIndex) {
      if (!this.followSubject || !this.camera || !this.controls) {
        return;
      }
      if (!this.followSmoothedLookAt) {
        this.lockFollowTransform(frameIndex);
        return;
      }
      this.updateFollowCamera(frameIndex, 1.0);
    },

    updateFollowCamera(frameIndex, smoothFactor = 0.18) {
      if (!this.camera || !this.controls) {
        return;
      }

      const pose = this.getFollowPelvisPose(frameIndex);
      if (!pose) {
        return;
      }

      if (!this.followSmoothedLookAt) {
        this.lockFollowTransform(frameIndex);
        return;
      }

      const prevLookAt = this.followSmoothedLookAt;
      const nextLookAt = followSubjectHorizontally(
        this.camera,
        this.controls,
        pose,
        prevLookAt,
        smoothFactor
      );

      if (nextLookAt && prevLookAt) {
        const dx = nextLookAt.x - prevLookAt.x;
        const dz = nextLookAt.z - prevLookAt.z;
        if ((dx !== 0 || dz !== 0) && Array.isArray(this.auxCameras)) {
          for (let i = 0; i < this.auxCameras.length; i++) {
            const auxCam = this.auxCameras[i];
            const auxCtrl = this.auxControls[i];
            if (auxCam && auxCtrl) {
              auxCtrl.target.x += dx;
              auxCtrl.target.z += dz;
              auxCam.position.x += dx;
              auxCam.position.z += dz;
              auxCtrl.update();
            }
          }
        }
      }

      this.followSmoothedLookAt = nextLookAt;
    },

    setCameraView(viewType) {
      if (!this.camera || !this.controls) return;
  
      const distance = this.camera.position.distanceTo(this.controls.target);
      const currentTarget = this.controls.target.clone(); // Keep current target
  
      // Define new positions based on view type relative to the CURRENT target
      let newPosition = new THREE.Vector3();
      const offset = Math.max(distance, 1.0); // Ensure a minimum distance
      const isoFactor = offset / Math.sqrt(3); // Factor for isometric views
  
      switch(viewType) {
        case 'top':
        case 'superior':
          newPosition.set(currentTarget.x, currentTarget.y + offset, currentTarget.z);
          break;
        case 'bottom':
        case 'inferior':
          newPosition.set(currentTarget.x, currentTarget.y - offset, currentTarget.z);
          break;
        case 'front':
        case 'sagittal_right':   // OpenCap: +Z = subject's right side
          newPosition.set(currentTarget.x, currentTarget.y, currentTarget.z + offset);
          break;
        case 'back':
        case 'sagittal_left':    // OpenCap: -Z = subject's left side
          newPosition.set(currentTarget.x, currentTarget.y, currentTarget.z - offset);
          break;
        case 'left':
        case 'posterior':        // OpenCap: -X = behind the subject
          newPosition.set(currentTarget.x - offset, currentTarget.y, currentTarget.z);
          break;
        case 'right':
        case 'anterior':         // OpenCap: +X = facing the subject's front
          newPosition.set(currentTarget.x + offset, currentTarget.y, currentTarget.z);
          break;
  
        // Handle Corner Views
        case 'frontTopRight':
          newPosition.set(currentTarget.x + isoFactor, currentTarget.y + isoFactor, currentTarget.z + isoFactor);
          break;
        case 'frontTopLeft':
          newPosition.set(currentTarget.x - isoFactor, currentTarget.y + isoFactor, currentTarget.z + isoFactor);
          break;
        case 'frontBottomRight':
          newPosition.set(currentTarget.x + isoFactor, currentTarget.y - isoFactor, currentTarget.z + isoFactor);
          break;
        case 'frontBottomLeft':
          newPosition.set(currentTarget.x - isoFactor, currentTarget.y - isoFactor, currentTarget.z + isoFactor);
          break;
        case 'backTopRight':
          newPosition.set(currentTarget.x + isoFactor, currentTarget.y + isoFactor, currentTarget.z - isoFactor);
          break;
        case 'backTopLeft':
          newPosition.set(currentTarget.x - isoFactor, currentTarget.y + isoFactor, currentTarget.z - isoFactor);
          break;
        case 'backBottomRight':
          newPosition.set(currentTarget.x + isoFactor, currentTarget.y - isoFactor, currentTarget.z - isoFactor);
          break;
        case 'backBottomLeft':
          newPosition.set(currentTarget.x - isoFactor, currentTarget.y - isoFactor, currentTarget.z - isoFactor);
          break;
  
        case 'default': // Added case for resetting to default view
        case 'isometric': {
          // Use the standard frontTopRight isometric view for 'default' or 'isometric'
          newPosition.set(currentTarget.x + isoFactor, currentTarget.y + isoFactor, currentTarget.z + isoFactor);
          break;
        }
        default:
          console.warn('Unknown view type:', viewType);
          return;
      }
  
      // *** Update controls target FIRST ***
      this.controls.target.copy(currentTarget);
  
      // Apply new position
      this.camera.position.copy(newPosition);
  
      // *** Update controls state AFTER position and target are set ***
      this.controls.update();

      if (this.followSubject) {
        this.lockFollowTransform(this.frame);
      }
  
      // Re-render the scene
      if (this.renderer) {
        this.renderer.render(this.scene, this.camera);
      }
    },
  
    resetCameraView() {
      if (!this.camera || !this.controls) return;

      const initialPosition = new THREE.Vector3(3.33, 3.5, -2.30);
      const initialTarget = new THREE.Vector3(0, 1, 0);

      // *** Update controls target FIRST ***
      this.controls.target.copy(initialTarget);

      // Apply new position
      this.camera.position.copy(initialPosition);

      // *** Update controls state AFTER position and target are set ***
      this.controls.update();

      if (this.followSubject) {
        this.lockFollowTransform(this.frame);
      }

      // Re-render the scene
      if (this.renderer) {
        this.renderer.render(this.scene, this.camera);
      }
    },

    // --- Split View (multi-camera) implementation ---

    // Normalized panel regions in CSS coordinates (origin = top-left of the canvas).
    // Returns an array of {x, y, w, h} sized as fractions of the canvas. The order
    // matches panel indices: 0 = primary, 1..N-1 = auxiliaries.
    _getSplitRegions(count) {
      const n = count !== undefined ? count : this.splitViewCount;
      if (n <= 1) return [{ x: 0, y: 0, w: 1, h: 1 }];
      if (n === 2) return [
        { x: 0,   y: 0, w: 0.5, h: 1 },
        { x: 0.5, y: 0, w: 0.5, h: 1 },
      ];
      if (n === 3) {
        const w = 1 / 3;
        return [
          { x: 0,     y: 0, w, h: 1 },
          { x: w,     y: 0, w, h: 1 },
          { x: 2 * w, y: 0, w, h: 1 },
        ];
      }
      // n === 4 — 2x2 grid, ordered: top-left, top-right, bottom-left, bottom-right.
      return [
        { x: 0,   y: 0,   w: 0.5, h: 0.5 },
        { x: 0.5, y: 0,   w: 0.5, h: 0.5 },
        { x: 0,   y: 0.5, w: 0.5, h: 0.5 },
        { x: 0.5, y: 0.5, w: 0.5, h: 0.5 },
      ];
    },

    // Return the camera and controls instance for a given panel index. Index 0
    // is the primary camera/controls; 1..N-1 map into the aux arrays.
    _getPanelCamera(index) {
      if (index === 0) return this.camera;
      return this.auxCameras[index - 1] || null;
    },
    _getPanelControls(index) {
      if (index === 0) return this.controls;
      return this.auxControls[index - 1] || null;
    },

    // Set a preset view on the camera at a specific panel index.
    onPanelSetView(panelIndex, viewType) {
      if (panelIndex === 0) {
        this.setCameraView(viewType);
        return;
      }
      const cam = this._getPanelCamera(panelIndex);
      const ctrls = this._getPanelControls(panelIndex);
      if (!cam || !ctrls) return;

      const distance = cam.position.distanceTo(ctrls.target);
      const currentTarget = ctrls.target.clone();

      const newPosition = new THREE.Vector3();
      const offset = Math.max(distance, 1.0);
      const isoFactor = offset / Math.sqrt(3);

      switch (viewType) {
        case 'top':
        case 'superior':
          newPosition.set(currentTarget.x, currentTarget.y + offset, currentTarget.z); break;
        case 'bottom':
        case 'inferior':
          newPosition.set(currentTarget.x, currentTarget.y - offset, currentTarget.z); break;
        case 'front':
        case 'sagittal_right':
          newPosition.set(currentTarget.x, currentTarget.y, currentTarget.z + offset); break;
        case 'back':
        case 'sagittal_left':
          newPosition.set(currentTarget.x, currentTarget.y, currentTarget.z - offset); break;
        case 'left':
        case 'posterior':
          newPosition.set(currentTarget.x - offset, currentTarget.y, currentTarget.z); break;
        case 'right':
        case 'anterior':
          newPosition.set(currentTarget.x + offset, currentTarget.y, currentTarget.z); break;
        case 'frontTopRight':
          newPosition.set(currentTarget.x + isoFactor, currentTarget.y + isoFactor, currentTarget.z + isoFactor); break;
        case 'frontTopLeft':
          newPosition.set(currentTarget.x - isoFactor, currentTarget.y + isoFactor, currentTarget.z + isoFactor); break;
        case 'frontBottomRight':
          newPosition.set(currentTarget.x + isoFactor, currentTarget.y - isoFactor, currentTarget.z + isoFactor); break;
        case 'frontBottomLeft':
          newPosition.set(currentTarget.x - isoFactor, currentTarget.y - isoFactor, currentTarget.z + isoFactor); break;
        case 'backTopRight':
          newPosition.set(currentTarget.x + isoFactor, currentTarget.y + isoFactor, currentTarget.z - isoFactor); break;
        case 'backTopLeft':
          newPosition.set(currentTarget.x - isoFactor, currentTarget.y + isoFactor, currentTarget.z - isoFactor); break;
        case 'backBottomRight':
          newPosition.set(currentTarget.x + isoFactor, currentTarget.y - isoFactor, currentTarget.z - isoFactor); break;
        case 'backBottomLeft':
          newPosition.set(currentTarget.x - isoFactor, currentTarget.y - isoFactor, currentTarget.z - isoFactor); break;
        case 'default':
        case 'isometric':
          newPosition.set(currentTarget.x + isoFactor, currentTarget.y + isoFactor, currentTarget.z + isoFactor); break;
        default:
          console.warn('Unknown view type (panel', panelIndex, '):', viewType);
          return;
      }

      ctrls.target.copy(currentTarget);
      cam.position.copy(newPosition);
      ctrls.update();
      if (this.followSubject) {
        const pose = this.getFollowPelvisPose(this.frame);
        if (pose) {
          snapFollowToSubject(cam, ctrls, pose);
        }
      }
      if (this.renderer) this.renderer.render(this.scene, this.camera);
    },

    // Reset a single panel's camera back to a sensible default.
    onPanelResetCamera(panelIndex) {
      if (panelIndex === 0) {
        this.resetCameraView();
        return;
      }
      const cam = this._getPanelCamera(panelIndex);
      const ctrls = this._getPanelControls(panelIndex);
      if (!cam || !ctrls) return;

      // Default each auxiliary panel to a different preset so the user gets a
      // useful starting layout (e.g. side + back views).
      const presets = ['right', 'left', 'front'];
      const preset = presets[(panelIndex - 1) % presets.length];
      const initialTarget = this.controls
        ? this.controls.target.clone()
        : new THREE.Vector3(0, 1, 0);
      ctrls.target.copy(initialTarget);
      this.onPanelSetView(panelIndex, preset);
    },

    // Choose how many camera panels to display. n must be in [1, 4].
    setSplitViewCount(n) {
      const target = Math.max(1, Math.min(4, Math.floor(n)));
      if (target === this.splitViewCount) return;

      const prev = this.splitViewCount;
      this.splitViewCount = target;

      if (target === 1) {
        this._disableSplitView();
      } else if (prev === 1) {
        // Going from single to multi-panel — create aux cameras/controls for the
        // additional panels and attach pointer routing.
        this._enableSplitView();
      } else {
        // Adjust the auxiliary count up or down in place.
        this._resizeSplitAuxes();
      }
      this.saveSettings && this.saveSettings();
    },

    // Backwards-compatible: keep the simple two-view toggle alias.
    toggleSplitView() {
      this.setSplitViewCount(this.splitViewCount > 1 ? 1 : 2);
    },

    _enableSplitView() {
      if (!this.renderer || !this.camera) {
        console.warn('[splitView] Cannot enable: renderer/camera not initialized.');
        return;
      }
      this._resizeSplitAuxes();
      this._attachSplitPointerHandlers();
      this.onResize();
      if (this.renderer && this.scene && this.camera) {
        this.renderer.render(this.scene, this.camera);
      }
    },

    _disableSplitView() {
      this._detachSplitPointerHandlers();

      // Dispose all auxiliary controls.
      for (const ctrls of this.auxControls) {
        try { ctrls.dispose(); } catch (e) { /* ignore */ }
      }
      this.auxControls = [];
      // Keep camera instances around in case the user re-enables split view
      // shortly. They'll be re-bound to fresh controls in _resizeSplitAuxes.

      // Re-enable the primary controls in case they were disabled by the pointer handler.
      if (this.controls) this.controls.enabled = true;

      // Restore full-canvas viewport/aspect.
      if (this.renderer) {
        const canvas = this.renderer.domElement;
        const dpr = this.renderer.getPixelRatio();
        const w = canvas.width / dpr;
        const h = canvas.height / dpr;
        this.renderer.setScissorTest(false);
        this.renderer.setViewport(0, 0, w, h);
      }
      this.onResize();
      if (this.renderer && this.scene && this.camera) {
        this.renderer.render(this.scene, this.camera);
      }
    },

    // Ensure auxCameras/auxControls have exactly (splitViewCount - 1) entries.
    _resizeSplitAuxes() {
      if (!this.renderer || !this.camera) return;
      const desired = Math.max(0, this.splitViewCount - 1);
      const targetA = this.controls
        ? this.controls.target.clone()
        : new THREE.Vector3(0, 1, 0);
      const distance = Math.max(1.0, this.camera.position.distanceTo(targetA));

      // Sensible default starting positions for auxiliary panels so each one
      // shows a different angle out of the box (right, left, front).
      const defaultOffsets = [
        new THREE.Vector3(distance, 0, 0),
        new THREE.Vector3(-distance, 0, 0),
        new THREE.Vector3(0, 0, distance),
      ];

      // Grow the auxiliary arrays as needed.
      while (this.auxCameras.length < desired) {
        const idx = this.auxCameras.length;
        const cam = new THREE.PerspectiveCamera(
          this.camera.fov,
          this.camera.aspect,
          this.camera.near,
          this.camera.far
        );
        const offset = defaultOffsets[idx % defaultOffsets.length];
        cam.position.set(
          targetA.x + offset.x,
          targetA.y + offset.y,
          targetA.z + offset.z
        );
        cam.lookAt(targetA);
        this.auxCameras.push(cam);
      }
      while (this.auxControls.length < desired) {
        const idx = this.auxControls.length;
        const cam = this.auxCameras[idx];
        const ctrls = new THREE_OC.OrbitControls(cam, this.renderer.domElement);
        ctrls.target.copy(targetA);
        ctrls.screenSpacePanning = true;
        ctrls.enableDamping = false;
        ctrls.minDistance = 0;
        ctrls.maxDistance = Infinity;
        ctrls.maxPolarAngle = Math.PI;
        ctrls.mirrorHorizontal = this.isPanelMirrored(idx + 1);
        ctrls.update();
        this.auxControls.push(ctrls);
      }

      // Shrink the arrays if going from a higher count to a lower one.
      while (this.auxControls.length > desired) {
        const ctrls = this.auxControls.pop();
        try { ctrls.dispose(); } catch (e) { /* ignore */ }
      }
      while (this.auxCameras.length > desired) {
        this.auxCameras.pop();
      }
    },

    _attachSplitPointerHandlers() {
      if (!this.renderer || !this.renderer.domElement) return;
      if (this._splitPointerHandler) return; // already attached

      const handler = (event) => {
        if (this.splitViewCount <= 1 || !this.renderer) return;
        const rect = this.renderer.domElement.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return;
        const px = (event.clientX - rect.left) / rect.width;
        const py = (event.clientY - rect.top) / rect.height;
        const regions = this._getSplitRegions();
        let activeIdx = 0;
        for (let i = 0; i < regions.length; i++) {
          const r = regions[i];
          if (px >= r.x && px < r.x + r.w && py >= r.y && py < r.y + r.h) {
            activeIdx = i;
            break;
          }
        }
        if (this.controls) this.controls.enabled = (activeIdx === 0);
        for (let i = 0; i < this.auxControls.length; i++) {
          this.auxControls[i].enabled = (activeIdx === i + 1);
        }
      };
      this._splitPointerHandler = handler;
      // Capture phase so we run before the OrbitControls bubble-phase handlers.
      this.renderer.domElement.addEventListener('pointerdown', handler, true);
      this.renderer.domElement.addEventListener('wheel', handler, true);
      this.renderer.domElement.addEventListener('touchstart', handler, true);
    },

    _detachSplitPointerHandlers() {
      if (!this.renderer || !this.renderer.domElement || !this._splitPointerHandler) return;
      this.renderer.domElement.removeEventListener('pointerdown', this._splitPointerHandler, true);
      this.renderer.domElement.removeEventListener('wheel', this._splitPointerHandler, true);
      this.renderer.domElement.removeEventListener('touchstart', this._splitPointerHandler, true);
      this._splitPointerHandler = null;
    },

    // --- Per-panel horizontal mirroring (offscreen RT + flipped quad blit) ---

    isPanelMirrored(panelIndex = 0) {
      return Boolean(Array.isArray(this.panelMirrored) && this.panelMirrored[panelIndex]);
    },

    setPanelMirrored(panelIndex, mirrored) {
      const idx = Math.max(0, Math.min(3, Math.floor(panelIndex)));
      const flag = Boolean(mirrored);
      if (!Array.isArray(this.panelMirrored)) {
        this.panelMirrored = [false, false, false, false];
      }
      this.$set(this.panelMirrored, idx, flag);
      const ctrls = this._getPanelControls(idx);
      if (ctrls) {
        ctrls.mirrorHorizontal = flag;
      }
    },

    resetPanelMirrors(defaultPanel0 = false) {
      for (let i = 0; i < 4; i++) {
        this.setPanelMirrored(i, i === 0 ? Boolean(defaultPanel0) : false);
      }
    },

    _ensureMirrorBlitResources(widthPx, heightPx) {
      const renderer = this.renderer;
      if (!renderer) return null;

      const w = Math.max(1, Math.floor(widthPx));
      const h = Math.max(1, Math.floor(heightPx));

      if (!this._mirrorRenderTarget) {
        const useMsaa = Boolean(
          renderer.capabilities &&
          renderer.capabilities.isWebGL2 &&
          !this.isHeadlessFastMode &&
          typeof THREE.WebGLMultisampleRenderTarget === 'function'
        );
        const rtOptions = {
          minFilter: THREE.LinearFilter,
          magFilter: THREE.LinearFilter,
          format: THREE.RGBAFormat,
          depthBuffer: true,
          stencilBuffer: false,
        };
        this._mirrorRenderTarget = useMsaa
          ? new THREE.WebGLMultisampleRenderTarget(w, h, rtOptions)
          : new THREE.WebGLRenderTarget(w, h, rtOptions);
        this._mirrorRenderTarget.texture.encoding = renderer.outputEncoding;
      } else {
        if (this._mirrorRenderTarget.width !== w || this._mirrorRenderTarget.height !== h) {
          this._mirrorRenderTarget.setSize(w, h);
        }
        if (this._mirrorRenderTarget.texture.encoding !== renderer.outputEncoding) {
          this._mirrorRenderTarget.texture.encoding = renderer.outputEncoding;
        }
      }

      if (!this._mirrorBlitScene) {
        this._mirrorBlitCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
        this._mirrorBlitGeometry = new THREE.PlaneBufferGeometry(2, 2);
        this._mirrorBlitMaterial = new THREE.ShaderMaterial({
          uniforms: {
            tDiffuse: { value: null },
          },
          vertexShader: [
            'varying vec2 vUv;',
            'void main() {',
            '  vUv = uv;',
            '  gl_Position = vec4(position.xy, 0.0, 1.0);',
            '}',
          ].join('\n'),
          fragmentShader: [
            'uniform sampler2D tDiffuse;',
            'varying vec2 vUv;',
            'void main() {',
            '  gl_FragColor = texture2D(tDiffuse, vec2(1.0 - vUv.x, vUv.y));',
            '}',
          ].join('\n'),
          depthTest: false,
          depthWrite: false,
        });
        this._mirrorBlitQuad = new THREE.Mesh(this._mirrorBlitGeometry, this._mirrorBlitMaterial);
        this._mirrorBlitQuad.frustumCulled = false;
        this._mirrorBlitScene = new THREE.Scene();
        this._mirrorBlitScene.add(this._mirrorBlitQuad);
      }

      return this._mirrorRenderTarget;
    },

    _disposeMirrorBlitResources() {
      if (this._mirrorRenderTarget) {
        try { this._mirrorRenderTarget.dispose(); } catch (e) { /* ignore */ }
        this._mirrorRenderTarget = null;
      }
      if (this._mirrorBlitGeometry) {
        try { this._mirrorBlitGeometry.dispose(); } catch (e) { /* ignore */ }
        this._mirrorBlitGeometry = null;
      }
      if (this._mirrorBlitMaterial) {
        try { this._mirrorBlitMaterial.dispose(); } catch (e) { /* ignore */ }
        this._mirrorBlitMaterial = null;
      }
      this._mirrorBlitQuad = null;
      this._mirrorBlitScene = null;
      this._mirrorBlitCamera = null;
    },

    _renderMirroredPass(scene, camera, vx, vyGL, vw, vh, useScissor) {
      const renderer = this.renderer;
      if (!renderer || !this._splitOriginalRender) return;

      const dpr = renderer.getPixelRatio();
      const rtW = Math.max(1, Math.round(vw * dpr));
      const rtH = Math.max(1, Math.round(vh * dpr));
      const rt = this._ensureMirrorBlitResources(rtW, rtH);
      if (!rt) {
        this._splitOriginalRender(scene, camera);
        return;
      }

      // Render the scene normally into the offscreen target (no scissor clipping).
      renderer.setScissorTest(false);
      renderer.setRenderTarget(rt);
      this._splitOriginalRender(scene, camera);
      renderer.setRenderTarget(null);

      // Blit horizontally flipped into the panel's viewport/scissor on the main canvas.
      renderer.setViewport(vx, vyGL, vw, vh);
      if (useScissor) {
        renderer.setScissor(vx, vyGL, vw, vh);
        renderer.setScissorTest(true);
      }
      this._mirrorBlitMaterial.uniforms.tDiffuse.value = rt.texture;
      this._splitOriginalRender(this._mirrorBlitScene, this._mirrorBlitCamera);
    },

    // Render the scene up to four times (one per panel) using viewport + scissor
    // on the same canvas. The primary camera draws panel 0; the aux cameras draw
    // panels 1..N-1. Any panel with panelMirrored[i] === true is rendered via a
    // horizontally flipped offscreen pass.
    _renderSplit(scene, camera) {
      if (!this._splitOriginalRender) return;
      const renderer = this.renderer;
      const canvas = renderer.domElement;
      const dpr = renderer.getPixelRatio();
      const fullW = canvas.width / dpr;
      const fullH = canvas.height / dpr;
      if (fullW < 2 || fullH < 2) {
        this._splitOriginalRender(scene, camera);
        return;
      }
      if (this.splitViewCount <= 1) {
        if (this.isPanelMirrored(0)) {
          this._renderMirroredPass(scene, camera, 0, 0, fullW, fullH, false);
        } else {
          this._splitOriginalRender(scene, camera);
        }
        return;
      }

      const regions = this._getSplitRegions();
      renderer.setScissorTest(true);

      for (let i = 0; i < regions.length; i++) {
        const r = regions[i];
        // CSS coords have origin at top-left; three.js viewport at bottom-left.
        const vx = Math.round(r.x * fullW);
        const vyTop = Math.round(r.y * fullH);
        const vw = Math.max(1, Math.round(r.w * fullW));
        const vh = Math.max(1, Math.round(r.h * fullH));
        const vyGL = Math.max(0, fullH - vyTop - vh);

        const panelCamera = i === 0 ? camera : (this.auxCameras[i - 1] || camera);
        if (panelCamera && panelCamera.isPerspectiveCamera) {
          panelCamera.aspect = vw / vh;
          panelCamera.updateProjectionMatrix();
        }

        if (this.isPanelMirrored(i)) {
          this._renderMirroredPass(scene, panelCamera, vx, vyGL, vw, vh, true);
        } else {
          renderer.setViewport(vx, vyGL, vw, vh);
          renderer.setScissor(vx, vyGL, vw, vh);
          renderer.setScissorTest(true);
          this._splitOriginalRender(scene, panelCamera);
        }
      }

      // Restore full-canvas viewport so downstream code (e.g. readPixels-based
      // capture flows) gets the expected behavior.
      renderer.setScissorTest(false);
      renderer.setViewport(0, 0, fullW, fullH);
    },

    // Inline style for the cube gizmo wrapper at a given panel index. Keeps each
    // gizmo centered horizontally inside its panel and just above the timeline
    // (or just above the bottom edge of its panel in 2x2 mode).
    getGizmoStyle(panelIndex) {
      const n = this.splitViewCount;
      if (n <= 1) return null; // use the default centered placement from CSS
      if (n === 2) {
        return { left: panelIndex === 0 ? '25%' : '75%', bottom: '80px' };
      }
      if (n === 3) {
        const positions = ['16.67%', '50%', '83.33%'];
        return { left: positions[panelIndex] || '50%', bottom: '80px' };
      }
      // n === 4 (2x2)
      const isTop = panelIndex < 2;
      const isLeft = panelIndex % 2 === 0;
      return {
        left: isLeft ? '25%' : '75%',
        // Top row sits inside the upper-half panels; bottom row sits just above
        // the timeline like the other modes.
        bottom: isTop ? 'calc(50% + 20px)' : '80px',
      };
    },

    alignCameraWithCapture(behindPlane = true, distanceBehind = null) {
      if (!this.camera || !this.controls) {
        console.warn('Camera or controls not initialized');
        return;
      }

      const extrResult = this.resolveCameraExtrinsics();
      if (!extrResult) {
        console.warn('No camera extrinsics available');
        return;
      }

      const pose = this.getCameraPoseFromExtrinsics(extrResult.extrinsics, 0);
      if (!pose) {
        console.warn('Failed to compute camera pose');
        return;
      }

      // Get intrinsics to calculate proper viewing distance
      const intrinsics = Array.isArray(this.cameraIntrinsics)
        ? this.cameraIntrinsics
        : this.normalizeMatrix3x3(this.cameraIntrinsics);
      
      // Calculate viewing distance from intrinsics if not provided
      let computedDistance = distanceBehind;
      if (behindPlane && computedDistance === null && intrinsics) {
        // Get image dimensions
        const videoElement = this.$refs.videoPreview;
        const normalizedSize = this.normalizeImageSize(this.cameraImageSize);
        const widthPx = normalizedSize?.width || videoElement?.videoWidth || 1920;
        const heightPx = normalizedSize?.height || videoElement?.videoHeight || 1080;
        
        const fx = Number(intrinsics[0][0]) || 1000;
        const fy = Number(intrinsics[1][1]) || 1000;
        
        // Image plane distance from capture camera (from computeVideoPlaneFrame)
        const imagePlaneDistance = 0.01; // meters
        
        // Calculate physical dimensions of image plane at imagePlaneDistance
        const planeWidth = (widthPx * imagePlaneDistance) / fx;
        const planeHeight = (heightPx * imagePlaneDistance) / fy;
        
        // To see the full image plane with correct perspective, the viewer should be
        // positioned at a distance where the plane subtends the same angle as the original FOV
        // This distance equals the image plane distance (to maintain same perspective)
        // But we add a small offset to be "behind" the plane for the window effect
        computedDistance = imagePlaneDistance + 0.2; // 20cm behind image plane
        
        console.log('Computed viewing distance from intrinsics:', {
          fx: fx.toFixed(2),
          fy: fy.toFixed(2),
          imageDimensions: [widthPx, heightPx],
          planeWidth: planeWidth.toFixed(3),
          planeHeight: planeHeight.toFixed(3),
          imagePlaneDistance: imagePlaneDistance.toFixed(3),
          viewerDistanceBehind: computedDistance.toFixed(3)
        });
      } else if (computedDistance === null) {
        computedDistance = 0.5; // Default fallback
      }

      // Find SMPL subject position (same logic as in computeVideoPlaneFrame)
      let subjectPoint = null;
      if (Array.isArray(this.smplSequences) && this.smplSequences.length > 0) {
        for (const seq of this.smplSequences) {
          if (!seq || !seq.joints || !seq.jointCount) {
            continue;
          }
          const jointStride = seq.jointStride || (seq.jointCount * 3);
          const totalFrames = jointStride > 0 ? Math.floor(seq.joints.length / jointStride) : 0;
          if (totalFrames <= 0) {
            continue;
          }
          const jointIndex = 0; // pelvis/root
          const start = jointIndex * 3;
          if (start + 2 < seq.joints.length) {
            subjectPoint = new THREE.Vector3(
              seq.joints[start],
              seq.joints[start + 1],
              seq.joints[start + 2]
            );
            break;
          }
        }
      }

      if (!subjectPoint) {
        subjectPoint = new THREE.Vector3(0, 0, 0);
      }

      let cameraPos;
      if (behindPlane) {
        // Position viewer camera BEHIND the image plane (away from SMPL)
        // Distance computed from intrinsics to maintain correct perspective
        const backwardDirection = pose.cameraForward.clone().negate();
        cameraPos = pose.cameraPosition.clone().add(
          backwardDirection.multiplyScalar(computedDistance)
        );
        console.log('Positioning camera behind image plane', {
          captureCamera: pose.cameraPosition.toArray(),
          viewerCamera: cameraPos.toArray(),
          distanceBehind: computedDistance.toFixed(3),
          computedFromIntrinsics: distanceBehind === null
        });
      } else {
        // Position at capture camera location
        cameraPos = pose.cameraPosition.clone();
        console.log('Positioning camera at capture location', {
          cameraPosition: cameraPos.toArray()
        });
      }

      // Position camera
      this.camera.position.copy(cameraPos);
      
      // Look at the subject (through the plane)
      this.controls.target.copy(subjectPoint);
      
      // Update controls
      this.controls.update();

      // Re-render
      if (this.renderer) {
        this.renderer.render(this.scene, this.camera);
      }

      console.log('Camera aligned - looking at SMPL through image plane', {
        cameraPosition: cameraPos.toArray(),
        lookingAt: subjectPoint.toArray()
      });
    },
  
  
  },
}
