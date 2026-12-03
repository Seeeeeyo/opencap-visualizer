import * as THREE from 'three'

export default {
  methods: {
    startRecording() {
      if (!this.renderer) return;
  
      // Reset to beginning when starting recording
      this.frame = 0;
      this.onNavigate(0);
  
      const canvas = this.renderer.domElement;
      const captureStreamFn = canvas.captureStream || canvas.mozCaptureStream;
      if (!captureStreamFn) {
        alert('Recording is not supported in this browser');
        return;
      }
      const captureFps = (
        this.liveMode && this.liveVisualInterpolation
          ? 60
          : (Number.isFinite(this.frameRate) && this.frameRate > 0 ? this.frameRate : 60)
      );
      const stream = captureStreamFn.call(canvas, captureFps);
  
      // Set the appropriate MIME type and file extension based on the selected format
      let mimeType, fileExtension;
  
    // Check which codecs are supported
    const supportedMimeTypes = [
      'video/webm;codecs=vp9',
      'video/webm;codecs=vp8',
      'video/webm',
      'video/mp4;codecs=h264',
      'video/mp4'
    ];
  
    const checkMimeType = (type) => {
      try {
        return MediaRecorder.isTypeSupported(type);
      } catch (e) {
        return false;
      }
    };
  
    // Determine best format based on user selection
      if (this.recordingFormat === 'mp4') {
      // For MP4, try to use H.264 codec (most compatible)
      if (checkMimeType('video/mp4;codecs=h264')) {
        mimeType = 'video/mp4;codecs=h264';
      fileExtension = '.mp4';
      } else {
      // Fallback to WebM if MP4 with H.264 isn't supported (better compatibility)
      console.warn('MP4 with H.264 not supported by browser, using WebM for better compatibility');
        this.recordingFormat = 'webm';
      if (checkMimeType('video/webm;codecs=vp8')) {
        mimeType = 'video/webm;codecs=vp8';
      } else {
        mimeType = supportedMimeTypes.find(checkMimeType) || 'video/webm';
      }
      fileExtension = '.webm';
    }
      } else {
      // For WebM
      if (checkMimeType('video/webm;codecs=vp8')) {
        // VP8 is more widely compatible than VP9
        mimeType = 'video/webm;codecs=vp8';
      } else if (checkMimeType('video/webm')) {
        mimeType = 'video/webm';
      } else {
        mimeType = supportedMimeTypes.find(checkMimeType) || 'video/webm';
      }
        fileExtension = '.webm';
      }
  
    console.log(`Using format: ${mimeType}`);
  
      // Update the file name based on the selected format
    this.recordingFileName = `opencap-recording${fileExtension}`;
  
    const createRecorderWithFallbacks = (targetStream, preferredMimeType) => {
      const optionSets = [
        { mimeType: preferredMimeType, videoBitsPerSecond: this.videoBitrate },
        { mimeType: preferredMimeType },
        {}
      ];
      for (const options of optionSets) {
        try {
          return new MediaRecorder(targetStream, options);
        } catch (createError) {
          console.warn('MediaRecorder creation failed with options', options, createError);
        }
      }
      return null;
    };

    // Try to create MediaRecorder with selected format
      this.mediaRecorder = createRecorderWithFallbacks(stream, mimeType);
      if (this.mediaRecorder) {
      console.log(`MediaRecorder created with: ${mimeType}, bitrate: ${this.videoBitrate}`);
      } else {
    console.warn(`Failed to create MediaRecorder with ${mimeType}, trying WebM fallback`);
  
    // Fallback to WebM if MP4 fails
    if (this.recordingFormat === 'mp4') {
      console.log('MP4 recording failed, falling back to WebM for compatibility');
      this.recordingFormat = 'webm';
      const webmMimeType = checkMimeType('video/webm;codecs=vp8') ? 'video/webm;codecs=vp8' : 'video/webm';
      
      this.mediaRecorder = createRecorderWithFallbacks(stream, webmMimeType);
      if (this.mediaRecorder) {
        console.log(`MediaRecorder created with WebM fallback: ${webmMimeType}`);
      } else {
        console.error('WebM fallback also failed');
        alert('Recording is not supported in your browser');
        return;
      }
    } else {
      console.error('Failed to create MediaRecorder');
        alert('Recording is not supported in your browser');
        return;
      }
      }
  
      this.recordedChunks = [];
      // Only reset currentLoop if not in infinite mode
      if (this.loopCount !== Infinity) {
        this.currentLoop = 1;
      } else {
        this.currentLoop = 0; // Keep it 0 for infinite
      }
  
    // Request data frequently to ensure better quality
      this.mediaRecorder.ondataavailable = (event) => {
      if (event.data && event.data.size > 0) {
          this.recordedChunks.push(event.data);
        }
      };
  
      this.mediaRecorder.onstop = () => {
      console.log(`Recording stopped. ${this.recordedChunks.length} chunks captured.`);
  
      if (this.recordedChunks.length === 0) {
        console.error('No data was recorded');
        alert('Failed to record video. Try using a different format or browser.');
        this.isRecording = false;
        return;
      }
  
      // Explicitly specify the MIME type when creating the blob
      const finalMimeType = this.mediaRecorder.mimeType || (this.recordingFormat === 'mp4' ? 'video/mp4' : 'video/webm');
  
      const options = {
        type: finalMimeType
      };
  
      console.log(`Creating blob with type: ${finalMimeType}`);
      const blob = new Blob(this.recordedChunks, options);
        const url = URL.createObjectURL(blob);
  
      // Check if we're in headless mode
      const isHeadless = this.$route.query.headless === 'true';
  
      if (isHeadless && typeof window.finishedRecording === 'function') {
        // For headless mode, pass the URL to the Node.js process
        console.log('[Headless] Recording finished, notifying Node.js process');
        window.finishedRecording(url);
      } else {
        // Normal download in browser
        const a = document.createElement('a');
        document.body.appendChild(a);
        a.style = 'display: none';
        a.href = url;
        a.download = this.recordingFileName;
        a.click();
  
        // Clean up
        setTimeout(() => {
          document.body.removeChild(a);
        window.URL.revokeObjectURL(url);
        }, 100);
      }
  
        this.recordedChunks = [];
        this.currentLoop = 0;
      };
  
    // Start recording with timeslices based on frame rate for smooth capture
    // This ensures data is captured at the right intervals for smooth video
    const timeslice = Math.max(100, Math.round(1000 / captureFps)); // keep chunks coarse enough for Firefox stability
    this.mediaRecorder.start(timeslice); // Capture at frame rate intervals
      this.isRecording = true;
  
      // If not already playing, start playback
      if (!this.playing) {
        this.togglePlay(true);
      }
    },
  
    stopRecording() {
      if (this.mediaRecorder && this.mediaRecorder.state !== 'inactive') {
        this.mediaRecorder.stop(); // This triggers the onstop event handler eventually
        this.isRecording = false;
        this.playing = false; // Explicitly stop playback
        this.currentLoop = 0;
        console.log('stopRecording called. isRecording and playing set to false.');
      }
    },
    handleVideoUpload(event) {
      const file = event.target.files[0];
      if (file && (file.type === 'video/mp4' || file.type === 'video/webm')) {
        // Clean up previous video URL if it exists
        if (this.videoUrl) {
          URL.revokeObjectURL(this.videoUrl);
        }
  
        this.videoFile = file;
        this.videoUrl = URL.createObjectURL(file);
        this.videoMinimized = false; // Ensure video starts in full size
  
        console.log('Video file loaded:', file.name);
  
        // Reset the input to allow reselecting the same file
        event.target.value = '';

        // Force a redraw
        this.$nextTick(() => {
          console.log('Video container should be visible now');
          this.drawProjectedSkeleton();
        });

        this.videoOverlayMode = true;
        this.saveSettings();
      }
    },
  
  handleVideoMetadata() {
      if (this.$refs.videoPreview) {
        this.videoDuration = this.$refs.videoPreview.duration;
        if (this.$refs.videoPreview.videoWidth && this.$refs.videoPreview.videoHeight) {
          this.cameraImageSize = {
            width: this.$refs.videoPreview.videoWidth,
            height: this.$refs.videoPreview.videoHeight
          };
        }
        console.log('Video duration:', this.videoDuration);
        
        // Trigger video plane creation/update now that video is ready
        if (this.videoPlaneSettings.visible && this.cameraExtrinsicsMap && Object.keys(this.cameraExtrinsicsMap).length > 0) {
          this.$nextTick(() => {
            this.ensureVideoPlane();
          });
        }
  
      // Estimate video frame rate - most common values are 30 or 60 fps
      // If the animation fps is much different than video, it could cause sync issues
      if (this.videoFile && this.videoFile.name) {
        // Try to extract fps from video name if it's included (like video_30fps.mp4)
        const fpsMatch = this.videoFile.name.match(/(\d+)fps/i);
        if (fpsMatch && fpsMatch[1]) {
          this.videoFrameRate = parseInt(fpsMatch[1], 10);
          console.log(`Detected video frame rate from filename: ${this.videoFrameRate}fps`);
        } else {
          // Default estimate based on common values
          this.videoFrameRate = 30;
          console.log(`Using default video frame rate: ${this.videoFrameRate}fps`);
        }
  
        // If animation frame rate is drastically different, log a warning
        if (Math.abs(this.frameRate - this.videoFrameRate) > 10) {
          console.warn(`Animation frame rate (${this.frameRate}fps) differs significantly from video (${this.videoFrameRate}fps). This may cause sync issues.`);
        }
      }
  
      // Set initial video position based on current frame
      if (this.frames.length > 0) {
        const totalFrames = this.frames.length - 1;
        const videoTimePosition = (this.frame / totalFrames) * this.videoDuration;
        this.$refs.videoPreview.currentTime = videoTimePosition;
      }
      
      // Set video playback rate to match current playSpeed
      if (this.$refs.videoPreview && typeof this.$refs.videoPreview.playbackRate !== 'undefined') {
        this.$refs.videoPreview.playbackRate = this.playSpeed;
        console.log(`Video playback rate set to: ${this.playSpeed}x on metadata load`);
      }
      
      if (this.videoPlaneSettings.visible) {
        this.$nextTick(() => this.ensureVideoPlane());
      }
      }
    },
  
  handleVideoTimeUpdate() {
    // Only sync if playing and not during a scrubbing operation
    if (this.playing && this.$refs.videoPreview && this.frames.length > 0 && this.videoDuration > 0) {
      // Get current video time
      const videoTime = this.$refs.videoPreview.currentTime;
  
      // Calculate what frame we should be on based on video time
      const frameProgress = videoTime / this.videoDuration;
      const totalFrames = this.frames.length - 1;
      const targetFrame = Math.round(frameProgress * totalFrames);
  
      // If we're more than 1 frame off, sync the animation
      if (Math.abs(targetFrame - this.frame) > 1) {
        console.log(`Video sync: Adjusting animation from frame ${this.frame} to ${targetFrame}`);
        // Update frame without calling onNavigate to avoid recursive sync
        const clampedTarget = Math.min(Math.max(targetFrame, 0), totalFrames);
        this.frame = clampedTarget;
        this.updateDisplayedTime(clampedTarget);
        this.frameAccumulator = 0;
  
        // Render the updated frame
        this.animateOneFrame();
      }

      this.$nextTick(() => this.drawProjectedSkeleton());
    }
  },

  toggleVideoOverlay() {
    this.videoOverlayMode = !this.videoOverlayMode;
    this.saveSettings();
    if (this.videoOverlayMode) {
      this.$nextTick(() => this.drawProjectedSkeleton());
    } else {
      this.clearProjectionCanvas();
    }
  },

  onVideoOverlayOpacityInput(value) {
    const clamped = Math.min(Math.max(Number(value) || 0, 0), 100);
    const normalized = parseFloat((clamped / 100).toFixed(2));
    if (this.videoOverlayOpacity !== normalized) {
      this.videoOverlayOpacity = normalized;
      this.saveSettings();
      if (this.videoOverlayMode) {
        this.drawProjectedSkeleton();
      }
    }
  },

  onVideoPlaneOpacityInput(value) {
    const clamped = Math.min(Math.max(Number(value) || 0, 10), 100);
    const normalized = parseFloat((clamped / 100).toFixed(2));
    if (this.videoPlaneSettings.opacity !== normalized) {
      this.videoPlaneSettings.opacity = normalized;
    }
  },

  // ---------------------------------------------------------------------------
  // Video plane helper utilities
  // ---------------------------------------------------------------------------

  toPlainNumeric(value) {
    if (value === null || value === undefined) {
      return null;
    }
    if (typeof value === 'number') {
      return Number.isFinite(value) ? value : null;
    }
    if (typeof value === 'string' && value.trim() !== '') {
      const parsed = Number(value);
      return Number.isFinite(parsed) ? parsed : null;
    }
    if (Array.isArray(value)) {
      return value.map(item => this.toPlainNumeric(item));
    }
    if (ArrayBuffer.isView(value) && typeof value.length === 'number') {
      return Array.from(value, item => this.toPlainNumeric(item));
    }
    return value;
  },

  flattenNumericArray(value) {
    if (value === null || value === undefined) {
      return null;
    }
    let elements;
    if (Array.isArray(value)) {
      elements = value.flat(Infinity);
    } else if (ArrayBuffer.isView(value) && typeof value.length === 'number') {
      elements = Array.from(value);
    } else {
      const parsed = Number(value);
      if (Number.isFinite(parsed)) {
        return [parsed];
      }
      return null;
    }
    const numeric = elements
      .map(element => Number(element))
      .filter(element => Number.isFinite(element));
    return numeric.length ? numeric : null;
  },

  normalizeMatrix3x3(value) {
    if (!value) {
      return null;
    }
    const plain = this.toPlainNumeric(value);
    const isMatrix = matrix =>
      Array.isArray(matrix) &&
      matrix.length === 3 &&
      matrix.every(
        row =>
          Array.isArray(row) &&
          row.length === 3 &&
          row.every(cell => Number.isFinite(Number(cell)))
      );
    if (isMatrix(plain)) {
      return plain.map(row => row.map(cell => Number(cell)));
    }
    if (Array.isArray(plain) && plain.length === 9) {
      const numeric = plain.map(cell => Number(cell));
      if (numeric.every(cell => Number.isFinite(cell))) {
        return [
          [numeric[0], numeric[1], numeric[2]],
          [numeric[3], numeric[4], numeric[5]],
          [numeric[6], numeric[7], numeric[8]]
        ];
      }
    }
    return null;
  },

  normalizeImageSize(value) {
    if (!value) {
      return null;
    }
    if (typeof value === 'object' && !Array.isArray(value) && value.width !== undefined && value.height !== undefined) {
      const width = Number(value.width);
      const height = Number(value.height);
      return Number.isFinite(width) && Number.isFinite(height)
        ? { width, height }
        : null;
    }
    const flatten = Array.isArray(value)
      ? value.flat(Infinity)
      : (ArrayBuffer.isView(value) && typeof value.length === 'number'
          ? Array.from(value)
          : null);
    if (flatten) {
      const numbers = flatten
        .map(entry => Number(entry))
        .filter(entry => Number.isFinite(entry));
      if (numbers.length >= 2) {
        return { width: numbers[0], height: numbers[1] };
      }
    }
    return null;
  },

  extractCameraRotationFrame(raw, frameIndex = 0) {
    if (!raw) {
      return null;
    }
    const clampIndex = (length) => Math.min(Math.max(frameIndex, 0), Math.max(0, length - 1));
    const isMatrix = matrix =>
      Array.isArray(matrix) &&
      matrix.length === 3 &&
      matrix.every(
        row =>
          Array.isArray(row) &&
          row.length === 3 &&
          row.every(cell => Number.isFinite(Number(cell)))
      );
    let value = this.toPlainNumeric(raw);
    if (!value) {
      return null;
    }
    while (Array.isArray(value) && value.length === 1 && !isMatrix(value[0])) {
      value = value[0];
    }
    if (isMatrix(value)) {
      return value.map(row => row.map(cell => Number(cell)));
    }
    if (Array.isArray(value)) {
      const candidate = value[clampIndex(value.length)];
      if (candidate !== undefined) {
        let frameValue = candidate;
        while (Array.isArray(frameValue) && frameValue.length === 1 && !isMatrix(frameValue[0])) {
          frameValue = frameValue[0];
        }
        if (isMatrix(frameValue)) {
          return frameValue.map(row => row.map(cell => Number(cell)));
        }
      }
    }
    if (Array.isArray(value) && value.length === 9) {
      const numeric = value.map(cell => Number(cell));
      if (numeric.every(cell => Number.isFinite(cell))) {
        return [
          [numeric[0], numeric[1], numeric[2]],
          [numeric[3], numeric[4], numeric[5]],
          [numeric[6], numeric[7], numeric[8]]
        ];
      }
    }
    return null;
  },

  extractCameraTranslationFrame(raw, frameIndex = 0) {
    if (!raw) {
      return null;
    }
    const clampIndex = (length) => Math.min(Math.max(frameIndex, 0), Math.max(0, length - 1));
    const isVector = vec =>
      Array.isArray(vec) &&
      vec.length === 3 &&
      vec.every(component => Number.isFinite(Number(component)));
    let value = this.toPlainNumeric(raw);
    if (!value) {
      return null;
    }
    while (Array.isArray(value) && value.length === 1 && !isVector(value[0])) {
      value = value[0];
    }
    if (isVector(value)) {
      return value.map(component => Number(component));
    }
    if (Array.isArray(value)) {
      const candidate = value[clampIndex(value.length)];
      if (candidate !== undefined) {
        let frameValue = candidate;
        while (Array.isArray(frameValue) && frameValue.length === 1 && !isVector(frameValue[0])) {
          frameValue = frameValue[0];
        }
        if (isVector(frameValue)) {
          return frameValue.map(component => Number(component));
        }
      }
    }
    if (Array.isArray(value) && value.length === 3) {
      const numeric = value.map(component => Number(component));
      return numeric.every(component => Number.isFinite(component)) ? numeric : null;
    }
    return null;
  },

  resolveCameraExtrinsics() {
    if (!this.cameraExtrinsicsMap) {
      return null;
    }
    if (this.cameraExtrinsicsMap['standalone_intrinsics']) {
      return {
        key: 'standalone_intrinsics',
        extrinsics: this.cameraExtrinsicsMap['standalone_intrinsics']
      };
    }
    if (this.smplSequences && this.smplSequences.length > 0) {
      for (const sequence of this.smplSequences) {
        const entry = this.cameraExtrinsicsMap[sequence.id];
        if (entry) {
          return { key: sequence.id, extrinsics: entry };
        }
      }
    }
    return null;
  },

  getCameraPoseFromExtrinsics(extrinsics, frameIndex = 0) {
    if (!extrinsics || (!extrinsics.cam_R && !extrinsics.cam_T)) {
      return null;
    }
    const rotationArray = this.extractCameraRotationFrame(extrinsics.cam_R, frameIndex);
    const translationArray = this.extractCameraTranslationFrame(extrinsics.cam_T, frameIndex);
    if (!rotationArray || !translationArray) {
      return null;
    }

    // Coordinate convention: cam_R is world→camera, cam_T is camera center in world
    // X_w = R * X_c + t  (where t is camera center)
    const R_cam = new THREE.Matrix3().set(
      rotationArray[0][0], rotationArray[0][1], rotationArray[0][2],
      rotationArray[1][0], rotationArray[1][1], rotationArray[1][2],
      rotationArray[2][0], rotationArray[2][1], rotationArray[2][2]
    );

    // cam_T is already the camera center in world coordinates
    const cameraPosition = new THREE.Vector3(
      Number(translationArray[0]) || 0,
      Number(translationArray[1]) || 0,
      Number(translationArray[2]) || 0
    );

    // Camera axes in world coordinates: R @ [axis in camera coords]
    const cameraForward = new THREE.Vector3(0, 0, 1).applyMatrix3(R_cam).normalize();
    const cameraRight = new THREE.Vector3(1, 0, 0).applyMatrix3(R_cam).normalize();
    const cameraUp = new THREE.Vector3(0, -1, 0).applyMatrix3(R_cam).normalize(); // Y-axis flipped (image Y down, world Y up)
    const planeNormal = cameraForward.clone().negate();

    // Debug logging for camera position
    if (frameIndex === 0) {
      console.log('[Camera Pose Debug]', {
        cam_T: translationArray,
        cameraPosition: cameraPosition.toArray(),
        cameraPosition_magnitude: cameraPosition.length().toFixed(3),
        cameraForward: cameraForward.toArray(),
        cameraUp: cameraUp.toArray()
      });
    }

    return {
      R_cam,
      cameraPosition,
      cameraForward,
      cameraRight,
      cameraUp,
      planeNormal
    };
  },

  computeVideoPlaneFrame(distanceInput, frameIndex = 0) {
    const extrResult = this.resolveCameraExtrinsics();
    if (!extrResult) {
      this.videoPlaneFrameCache = null;
      return null;
    }
    const pose = this.getCameraPoseFromExtrinsics(extrResult.extrinsics, frameIndex);
    if (!pose) {
      this.videoPlaneFrameCache = null;
      return null;
    }

    const intrinsics = Array.isArray(this.cameraIntrinsics)
      ? this.cameraIntrinsics
      : this.normalizeMatrix3x3(this.cameraIntrinsics);

    const videoElement = this.$refs.videoPreview;
    const fallbackWidth = videoElement?.videoWidth || 0;
    const fallbackHeight = videoElement?.videoHeight || 0;
    const normalizedSize = this.normalizeImageSize(this.cameraImageSize);
    const sliderDistanceMin = 0.05;
    const sliderDistanceMax = 50.0;
    const sliderWidthMax = 100.0;

    if (!intrinsics) {
      this.videoPlaneFrameCache = null;
      return null;
    }

    const fx = Number(intrinsics[0][0]) || 0;
    const fy = Number(intrinsics[1][1]) || 0;
    const cx = Number(intrinsics[0][2]) || 0;
    const cy = Number(intrinsics[1][2]) || 0;
    if (fx === 0 || fy === 0) {
      this.videoPlaneFrameCache = null;
      return null;
    }

    let widthPx = normalizedSize && Number.isFinite(Number(normalizedSize.width))
      ? Number(normalizedSize.width)
      : 0;
    let heightPx = normalizedSize && Number.isFinite(Number(normalizedSize.height))
      ? Number(normalizedSize.height)
      : 0;

    if (fallbackWidth && fallbackHeight) {
      widthPx = fallbackWidth;
      heightPx = fallbackHeight;
    } else {
      if (!widthPx && fallbackWidth) {
        widthPx = fallbackWidth;
      }
      if (!heightPx && fallbackHeight) {
        heightPx = fallbackHeight;
      }
    }

    if (!widthPx || !heightPx) {
      this.videoPlaneFrameCache = null;
      return null;
    }

    const safeFrameIndex = Math.max(0, Math.floor(Number.isFinite(frameIndex) ? frameIndex : 0));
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
        const clampedFrame = Math.min(safeFrameIndex, totalFrames - 1);
        const jointIndex = 0; // pelvis/root
        const start = clampedFrame * jointStride + jointIndex * 3;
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
      subjectPoint = pose.cameraPosition.clone().add(
        pose.cameraForward.clone().multiplyScalar(Math.max(1, Number(distanceInput) || 1))
      );
    }

    const cameraToSubject = subjectPoint.clone().sub(pose.cameraPosition);
    const subjectDepth = cameraToSubject.dot(pose.cameraForward);

    let effectiveDistance = Math.min(
      sliderDistanceMax,
      Math.max(sliderDistanceMin, Number(distanceInput) || 1)
    );
    if (Number.isFinite(subjectDepth) && subjectDepth > 0.05) {
      if (!this.videoPlaneDistanceLockedByUser) {
        // Place the plane at the actual subject depth for physical accuracy
        // This represents the camera's view plane at the distance where the subject was captured
        const autoDistance = Math.min(
          sliderDistanceMax,
          Math.max(sliderDistanceMin, subjectDepth)
        );
        effectiveDistance = autoDistance;
        if (!Number.isFinite(this.videoPlaneSettings.distance) ||
            Math.abs(this.videoPlaneSettings.distance - autoDistance) > 1e-3) {
          this.suppressVideoPlaneDistanceWatcher = true;
          this.videoPlaneSettings.distance = parseFloat(autoDistance.toFixed(3));
          this.$nextTick(() => {
            this.suppressVideoPlaneDistanceWatcher = false;
          });
        }
      }
    }

    // Debug logging for depth calculation
    if (safeFrameIndex === 0) {
      console.log('[Video Plane Debug]', {
        subjectPoint: subjectPoint.toArray(),
        cameraPosition: pose.cameraPosition.toArray(),
        cameraToSubject: cameraToSubject.toArray(),
        cameraToSubject_magnitude: cameraToSubject.length().toFixed(3),
        subjectDepth: subjectDepth.toFixed(3),
        effectiveDistance: effectiveDistance.toFixed(3),
        ratio: (effectiveDistance / subjectDepth).toFixed(3)
      });
    }

    // Place the image plane very close to the camera (represents camera sensor/viewfinder)
    // The SMPL will be at the full captured distance from this plane
    // Use a very small distance to avoid z-fighting but keep plane essentially at camera
    const imagePlaneDistance = 0.01; // meters from camera (essentially at camera position)
    
    // Calculate plane dimensions at this fixed distance
    const xLeft = (-cx) * imagePlaneDistance / fx;
    const xRight = (widthPx - cx) * imagePlaneDistance / fx;
    const yTop = (-cy) * imagePlaneDistance / fy;
    const yBottom = (heightPx - cy) * imagePlaneDistance / fy;

    const cornersCam = [
      new THREE.Vector3(xLeft, yTop, imagePlaneDistance),      // Top-left
      new THREE.Vector3(xRight, yTop, imagePlaneDistance),     // Top-right
      new THREE.Vector3(xLeft, yBottom, imagePlaneDistance),   // Bottom-left
      new THREE.Vector3(xRight, yBottom, imagePlaneDistance)   // Bottom-right
    ];

    const centerCam = cornersCam[0].clone().add(cornersCam[3]).multiplyScalar(0.5);
    const baseWidth = xRight - xLeft;
    const baseHeight = yBottom - yTop;

    // Calculate the "virtual" width at subject depth for proper scaling
    const virtualWidthAtSubject = baseWidth * (effectiveDistance / imagePlaneDistance);
    
    if (Number.isFinite(virtualWidthAtSubject) && virtualWidthAtSubject > 0) {
      this.videoPlaneBaseWidth = virtualWidthAtSubject;
      if (!this.videoPlaneWidthLockedByUser) {
        const currentWidth = Number(this.videoPlaneSettings.width);
        const autoWidth = Math.min(sliderWidthMax, Math.max(0.1, virtualWidthAtSubject));
        if (!Number.isFinite(currentWidth) || Math.abs(currentWidth - autoWidth) > 1e-3) {
          this.suppressVideoPlaneWidthWatcher = true;
          this.videoPlaneSettings.width = parseFloat(autoWidth.toFixed(3));
          this.$nextTick(() => {
            this.suppressVideoPlaneWidthWatcher = false;
          });
        }
      }
    }

    const targetWidth = Math.min(
      sliderWidthMax,
      Math.max(0.05, Number(this.videoPlaneSettings.width) || 1)
    );
    // Scale from actual baseWidth to targetWidth (since plane is at different distance)
    const scale = Number.isFinite(targetWidth) && baseWidth > 0
      ? Math.max(0.05, targetWidth / baseWidth)
      : 1;

    const centerX = centerCam.x;
    const centerY = centerCam.y;

    const localCorners = cornersCam.map(corner => new THREE.Vector3(
      (corner.x - centerX) * scale,
      (centerY - corner.y) * scale,
      0
    ));

    // Position the plane center in world space
    // Formula: P_plane = t_f + R @ [cx, cy, d] where t_f is camera center
    // Transform from camera space to world space: X_w = R * X_c + t
    const planeCenterWorld = centerCam.clone()
      .applyMatrix3(pose.R_cam)
      .add(pose.cameraPosition);

    // Debug: verify plane positioning and scaling
    if (safeFrameIndex === 0) {
      const cameraToPlaneVec = planeCenterWorld.clone().sub(pose.cameraPosition);
      const planeDistanceFromCamera = cameraToPlaneVec.dot(pose.cameraForward);
      const planeToSubjectVec = subjectPoint.clone().sub(planeCenterWorld);
      const subjectDistanceFromPlane = planeToSubjectVec.length();
      const subjectDepthFromPlane = planeToSubjectVec.dot(pose.cameraForward);
      console.log('[Plane Position Debug]', {
        imagePlaneDistance: imagePlaneDistance.toFixed(3),
        planeDistanceFromCamera: planeDistanceFromCamera.toFixed(3),
        subjectDepth: subjectDepth.toFixed(3),
        subjectDistanceFromPlane: subjectDistanceFromPlane.toFixed(3),
        subjectDepthFromPlane: subjectDepthFromPlane.toFixed(3),
        expectedSubjectDepthFromPlane: (subjectDepth - imagePlaneDistance).toFixed(3),
        baseWidth: baseWidth.toFixed(3),
        virtualWidthAtSubject: virtualWidthAtSubject.toFixed(3),
        scale: scale.toFixed(3),
        planeCenterWorld: planeCenterWorld.toArray(),
        subjectPoint: subjectPoint.toArray()
      });
    }

    const frame = {
      extrinsicsKey: extrResult.key,
      pose,
      effectiveDistance,
      cornersCam,
      localCorners,
      planeCenterWorld,
      cameraRight: pose.cameraRight.clone(),
      cameraUp: pose.cameraUp.clone(),
      planeNormal: pose.planeNormal.clone(),
      baseWidth,
      baseHeight,
      pixelSize: { width: widthPx, height: heightPx },
      intrinsics,
      principalPoint: { cx, cy },
      subjectDepth
    };

    this.videoPlaneFrameCache = frame;
    return frame;
  },

  buildVideoPlaneGeometry(frame) {
    if (!frame || !frame.localCorners || frame.localCorners.length !== 4) {
      return null;
    }
    const [topLeft, topRight, bottomLeft, bottomRight] = frame.localCorners;
    const positions = new Float32Array([
      topLeft.x, topLeft.y, 0,
      bottomLeft.x, bottomLeft.y, 0,
      topRight.x, topRight.y, 0,
      bottomLeft.x, bottomLeft.y, 0,
      bottomRight.x, bottomRight.y, 0,
      topRight.x, topRight.y, 0
    ]);
    const uvs = new Float32Array([
      0, 1,
      0, 0,
      1, 1,
      0, 0,
      1, 0,
      1, 1
    ]);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geometry.computeVertexNormals();
    return geometry;
  },

  ensureVideoPlane() {
    if (!this.videoPlaneSettings.visible || !this.scene || !this.camera || !this.videoFile) {
      console.log('Video plane not ready:', {
        visible: this.videoPlaneSettings.visible,
        scene: !!this.scene,
        camera: !!this.camera,
        videoFile: !!this.videoFile
      });
      return;
    }
    const videoElement = this.$refs.videoPreview;
    if (!videoElement || videoElement.readyState < 2) {
      console.log('Video element not ready:', {
        videoElement: !!videoElement,
        readyState: videoElement ? videoElement.readyState : 'N/A'
      });
      return;
    }
    console.log('Ensuring video plane is created and visible');

    if (!this.videoTexture) {
      this.videoTexture = new THREE.VideoTexture(videoElement);
      this.videoTexture.encoding = THREE.sRGBEncoding;
      this.videoTexture.generateMipmaps = false;
      this.videoTexture.minFilter = THREE.LinearFilter;
      this.videoTexture.magFilter = THREE.LinearFilter;
    }

    if (!this.videoPlane) {
      const geometry = new THREE.PlaneGeometry(1, 1);
      const material = new THREE.MeshBasicMaterial({
        map: this.videoTexture,
        transparent: true,
        opacity: this.videoPlaneSettings.opacity,
        side: THREE.DoubleSide,
        depthWrite: false
      });
      this.videoPlane = new THREE.Mesh(geometry, material);
      this.videoPlane.renderOrder = 1;
      this.videoPlane.frustumCulled = false;
      this.scene.add(this.videoPlane);
    } else if (this.videoPlane.material && this.videoPlane.material.map !== this.videoTexture) {
      this.videoPlane.material.map = this.videoTexture;
      this.videoPlane.material.needsUpdate = true;
    }

    this.updateVideoPlaneGeometry();
    this.updateVideoPlaneMaterial();
    this.updateVideoPlaneTransform();
  },

  updateVideoPlaneGeometry() {
    if (!this.videoPlane) {
      return;
    }
    const distance = Math.max(0.05, Number(this.videoPlaneSettings.distance) || 1);
    const frameIndex = Math.max(0, Math.floor(Number.isFinite(this.frame) ? this.frame : 0));
    const frame = this.computeVideoPlaneFrame(distance, frameIndex);
    if (frame) {
      const geometry = this.buildVideoPlaneGeometry(frame);
      if (geometry) {
        if (this.videoPlane.geometry) {
          this.videoPlane.geometry.dispose();
        }
        this.videoPlane.geometry = geometry;
        return;
      }
    }

    // Fallback geometry when camera information is unavailable
    const aspect = this.getVideoAspect();
    const width = Math.max(0.1, Number(this.videoPlaneSettings.width) || 3);
    const height = width / aspect;
    const geometry = new THREE.PlaneGeometry(width, height);
    if (this.videoPlane.geometry) {
      this.videoPlane.geometry.dispose();
    }
    this.videoPlane.geometry = geometry;
    this.videoPlaneFrameCache = null;
  },

  updateVideoPlaneMaterial() {
    if (!this.videoPlane) {
      return;
    }
    const material = this.videoPlane.material;
    if (material) {
      material.opacity = this.videoPlaneSettings.opacity;
      material.transparent = material.opacity < 0.999;
      material.depthWrite = false;
      material.needsUpdate = true;
    }
  },

  updateVideoPlaneTransform() {
    if (!this.videoPlane || !this.camera) {
      return;
    }
    const shouldBeVisible = !!(this.videoPlaneSettings.visible && this.videoFile);
    this.videoPlane.visible = shouldBeVisible;
    if (!shouldBeVisible) {
      return;
    }

    let distanceSetting = Math.max(0.05, Number(this.videoPlaneSettings.distance) || 1);
    const frameIndex = Math.max(0, Math.floor(Number.isFinite(this.frame) ? this.frame : 0));
    let frame = this.videoPlaneFrameCache;
    if (!frame || Math.abs(frame.distance - distanceSetting) > 1e-3) {
      frame = this.computeVideoPlaneFrame(distanceSetting, frameIndex);
      if (frame) {
        distanceSetting = frame.distance;
      }
    }

    if (frame) {
      this.videoPlane.position.copy(frame.planeCenterWorld);
      const planeMatrix = new THREE.Matrix4().makeBasis(
        frame.cameraRight.clone().normalize(),
        frame.cameraUp.clone().normalize(),
        frame.planeNormal.clone().normalize()
      );
      this.videoPlane.quaternion.setFromRotationMatrix(planeMatrix);
      this.videoPlane.updateMatrixWorld(true);
      this.videoPlaneExtrinsicsKey = `${frame.extrinsicsKey || 'camera'}_frame0`;
      this._lastAppliedPlaneDistance = distanceSetting;
      this.videoPlaneSettings.followCamera = false;
      return;
    }

    // Fallback: follow viewer camera if extrinsics are unavailable
    this.videoPlaneFrameCache = null;
    this.videoPlaneExtrinsicsKey = null;
    this._lastAppliedPlaneDistance = undefined;
    if (!this._videoPlaneCameraPosition) {
      this._videoPlaneCameraPosition = new THREE.Vector3();
      this._videoPlaneCameraDirection = new THREE.Vector3();
      this._videoPlaneTempVec = new THREE.Vector3();
    }
    const cameraPosition = this._videoPlaneCameraPosition;
    const cameraDirection = this._videoPlaneCameraDirection;
    this.camera.getWorldPosition(cameraPosition);
    this.camera.getWorldDirection(cameraDirection);

    if (this.videoPlaneSettings.followCamera) {
      const planePosition = this._videoPlaneTempVec;
      const fallbackDistance = Number(this.videoPlaneSettings.distance) || 0;
      planePosition.copy(cameraDirection).multiplyScalar(fallbackDistance);
      planePosition.add(cameraPosition);
      this.videoPlane.position.copy(planePosition);
    }

    this.videoPlane.lookAt(cameraPosition);
  },

  disposeVideoPlane() {
    if (this.videoPlane) {
      if (this.scene) {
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
    if (this.videoTexture) {
      this.videoTexture.dispose();
      this.videoTexture = null;
    }
    this.videoPlaneFrameCache = null;
    this.videoPlaneBaseWidth = null;
    this.videoPlaneWidthLockedByUser = false;
    this.videoPlaneDistanceLockedByUser = false;
    this.suppressVideoPlaneWidthWatcher = false;
    this.suppressVideoPlaneDistanceWatcher = false;
    this._lastAppliedPlaneDistance = undefined;
    this.videoPlaneExtrinsicsKey = null;
  },

  getVideoAspect() {
    const videoElement = this.$refs.videoPreview;
    if (videoElement && videoElement.videoWidth && videoElement.videoHeight) {
      const aspect = videoElement.videoWidth / videoElement.videoHeight;
      if (Number.isFinite(aspect) && aspect > 0) {
        return aspect;
      }
    }
    return 16 / 9;
  },

  toggleVideoPreview() {
    this.videoMinimized = !this.videoMinimized;

    // Adjust width based on minimized state
      if (this.videoMinimized) {
        this.videoSize.width = 200;
                    } else {
        this.videoSize.width = 300;
      }
    },
  
  closeVideo() {
    if (this.videoUrl) {
      URL.revokeObjectURL(this.videoUrl);
    }
    this.disposeVideoPlane();
    this.videoFile = null;
    this.videoUrl = null;
    this.videoDuration = 0;
    console.log('Video closed');

      // Reset position and size for next time
      this.videoPosition = { x: 20, y: 20 };
      this.videoSize = { width: 300, height: 'auto' };
      this.clearProjectionCanvas();
      this.saveSettings();
    },
  
    handleVideoError(event) {
      console.error('Video error:', event);
      const video = event.target;
      console.log('Video element state:', {
        error: video.error,
        networkState: video.networkState,
        readyState: video.readyState,
        src: video.src,
        currentSrc: video.currentSrc
      });
    },
  
    startDrag(event) {
      // Handle both mouse and touch events
      const clientX = event.clientX || (event.touches && event.touches[0].clientX);
      const clientY = event.clientY || (event.touches && event.touches[0].clientY);
  
      if (!clientX || !clientY) return;
  
      this.isDragging = true;
      this.dragOffset = {
        x: clientX - this.videoPosition.x,
        y: clientY - this.videoPosition.y
      };
  
      // Add move and end event listeners
      if (event.type === 'mousedown') {
        window.addEventListener('mousemove', this.doDrag);
        window.addEventListener('mouseup', this.stopDrag);
      } else {
        window.addEventListener('touchmove', this.doDrag);
        window.addEventListener('touchend', this.stopDrag);
      }
  
      // Prevent default to avoid text selection
      event.preventDefault();
    },
  
    doDrag(event) {
      if (!this.isDragging) return;
  
      const clientX = event.clientX || (event.touches && event.touches[0].clientX);
      const clientY = event.clientY || (event.touches && event.touches[0].clientY);
  
      if (!clientX || !clientY) return;
  
      // Calculate new position
      this.videoPosition = {
        x: clientX - this.dragOffset.x,
        y: clientY - this.dragOffset.y
      };
  
      // Ensure the video stays within the viewport
      const viewport = {
        width: window.innerWidth,
        height: window.innerHeight
      };
  
      // Prevent dragging too far off-screen
      if (this.videoPosition.x < -this.videoSize.width + 100) {
        this.videoPosition.x = -this.videoSize.width + 100;
      }
      if (this.videoPosition.x > viewport.width - 100) {
        this.videoPosition.x = viewport.width - 100;
      }
      if (this.videoPosition.y < 0) {
        this.videoPosition.y = 0;
      }
      if (this.videoPosition.y > viewport.height - 50) {
        this.videoPosition.y = viewport.height - 50;
      }
  
      event.preventDefault();
    },
  
    stopDrag() {
      this.isDragging = false;
  
      // Remove event listeners
      window.removeEventListener('mousemove', this.doDrag);
      window.removeEventListener('mouseup', this.stopDrag);
      window.removeEventListener('touchmove', this.doDrag);
      window.removeEventListener('touchend', this.stopDrag);
    },
  
    startResize(event) {
      // Handle both mouse and touch events
      const clientX = event.clientX || (event.touches && event.touches[0].clientX);
      const clientY = event.clientY || (event.touches && event.touches[0].clientY);
  
      if (!clientX || !clientY) return;
  
      this.isResizing = true;
      this.resizeStartPosition = { x: clientX, y: clientY };
      this.resizeStartSize = { ...this.videoSize };
  
      // Add move and end event listeners
      if (event.type === 'mousedown') {
        window.addEventListener('mousemove', this.doResize);
        window.addEventListener('mouseup', this.stopResize);
      } else {
        window.addEventListener('touchmove', this.doResize);
        window.addEventListener('touchend', this.stopResize);
      }
  
      // Prevent default to avoid text selection
      event.preventDefault();
    },
  
    doResize(event) {
      if (!this.isResizing) return;
  
      const clientX = event.clientX || (event.touches && event.touches[0].clientX);
      const clientY = event.clientY || (event.touches && event.touches[0].clientY);
  
      if (!clientX || !clientY) return;
  
      // Calculate width change
      const widthChange = clientX - this.resizeStartPosition.x;
      const heightChange = clientY - this.resizeStartPosition.y;
  
      // Update width with minimum size constraints
      const newWidth = Math.max(200, this.resizeStartSize.width + widthChange);
      this.videoSize.width = newWidth;
  
      event.preventDefault();
    },
  
    stopResize() {
      this.isResizing = false;
  
      // Remove event listeners
      window.removeEventListener('mousemove', this.doResize);
      window.removeEventListener('mouseup', this.stopResize);
      window.removeEventListener('touchmove', this.doResize);
      window.removeEventListener('touchend', this.stopResize);
    },
  },
}
