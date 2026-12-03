import * as THREE from 'three'
import { smplAxios as axiosInstance, SMPL_SKELETON_EDGES } from '@/util/smplService.js'

export default {
  methods: {
    async processSmplSequenceFile(file, intrinsicsFile = null) {
      try {
        const formData = new FormData();
        formData.append('file', file);
        
        // Add intrinsics file if provided
        if (intrinsicsFile) {
          formData.append('intrinsics_file', intrinsicsFile);
          console.log(`Including intrinsics file: ${intrinsicsFile.name}`);
        }
  
        if (!this.scene && !this.sceneInitializing) {
          this.sceneInitializing = true;
          await this.$nextTick();
          this.initScene();
        }

        // If scene isn't properly initialized (no animations/frames), load example JSON first
        // This is the same trick used when loading SMPL via JSON share files
        if ((!this.animations || this.animations.length === 0) && (!this.frames || this.frames.length === 0)) {
          try {
            console.log('Loading example mocap file to initialize scene for PKL import...');
            const exampleResponse = await fetch('/samples/squat/sample_mocap.json');
            const exampleData = await exampleResponse.json();
            
            // Add the example data as a temporary animation to initialize the scene
            const tempAnimIndex = this.animations.length;
            const fileFps = this.calculateFrameRate(exampleData.time);
            
            this.animations.push({
              data: exampleData,
              offset: new THREE.Vector3(0, 0, 0),
              rotation: new THREE.Euler(0, 0, 0, 'XYZ'),
              fileName: 'temp_example.json',
              trialName: 'Temp Subject',
              visible: true,
              playable: true,
              calculatedFps: fileFps
            });
            
            if (this.animations.length === 1) {
              this.frames = exampleData.time;
              this.trial = { results: [] };
              this.frameRate = fileFps;
              this.frame = 0;
              if (Array.isArray(exampleData.time) && exampleData.time.length > 0) {
                this.updateDisplayedTime(0);
              } else {
                this.time = "0.000";
              }
            }
            
            // Initialize and extract marker data to properly set up the scene
            this.initializeAlphaValue(tempAnimIndex);
            this.extractMarkerDataFromJson(exampleData, tempAnimIndex, 'temp_example.json');
            
            // Wait a moment for initialization, then remove the temporary animation
            await new Promise(resolve => setTimeout(resolve, 100));
            
            // Remove the temporary example animation
            this.animations.splice(tempAnimIndex, 1);
            this.meshes = {}; // Clear meshes to start fresh
            
            console.log('Example file loaded and removed, scene initialized for PKL import');
          } catch (error) {
            console.error('Error loading example file for PKL import:', error);
          }
        }
  
        const response = await axiosInstance.post('/api/smpl/sequence', formData, {
          headers: { 'Content-Type': 'multipart/form-data' }
        });
  
        await this.addSmplSequence(response.data, file.name);
        this.$toasted.success(`SMPL file loaded: ${file.name}`);
      } catch (error) {
        console.error('Error processing SMPL file:', error);
        let errorMessage = `Failed to load SMPL file: ${file.name}`;
        if (error.response && error.response.data) {
          const detail = error.response.data.detail || error.response.data.message || JSON.stringify(error.response.data);
          console.error('Backend error details:', detail);
          errorMessage += ` - ${detail}`;
        }
        this.$toasted.error(errorMessage);
      }
    },
    async processSkeletonSequenceFile(file, intrinsicsFile = null) {
      try {
        const formData = new FormData();
        formData.append('file', file);
        
        // Add intrinsics file if provided
        if (intrinsicsFile) {
          formData.append('intrinsics_file', intrinsicsFile);
          console.log(`Including intrinsics file for skeleton: ${intrinsicsFile.name}`);
        }
  
        if (!this.scene && !this.sceneInitializing) {
          this.sceneInitializing = true;
          await this.$nextTick();
          this.initScene();
        }

        // If scene isn't properly initialized, load example JSON first
        if ((!this.animations || this.animations.length === 0) && (!this.frames || this.frames.length === 0)) {
          try {
            console.log('Loading example mocap file to initialize scene for skeleton import...');
            const exampleResponse = await fetch('/samples/squat/sample_mocap.json');
            const exampleData = await exampleResponse.json();
            
            const tempAnimIndex = this.animations.length;
            const fileFps = this.calculateFrameRate(exampleData.time);
            
            this.animations.push({
              data: exampleData,
              offset: new THREE.Vector3(0, 0, 0),
              rotation: new THREE.Euler(0, 0, 0, 'XYZ'),
              fileName: 'temp_example.json',
              trialName: 'Temp Subject',
              visible: true,
              playable: true,
              calculatedFps: fileFps
            });
            
            if (this.animations.length === 1) {
              this.frames = exampleData.time;
              this.trial = { results: [] };
              this.frameRate = fileFps;
              this.frame = 0;
              if (Array.isArray(exampleData.time) && exampleData.time.length > 0) {
                this.updateDisplayedTime(0);
              } else {
                this.time = "0.000";
              }
            }
            
            this.initializeAlphaValue(tempAnimIndex);
            this.extractMarkerDataFromJson(exampleData, tempAnimIndex, 'temp_example.json');
            
            await new Promise(resolve => setTimeout(resolve, 100));
            
            this.animations.splice(tempAnimIndex, 1);
            this.meshes = {};
            
            console.log('Example file loaded and removed, scene initialized for skeleton import');
          } catch (error) {
            console.error('Error loading example file for skeleton import:', error);
          }
        }
  
        const response = await axiosInstance.post('/api/smpl/skeleton', formData, {
          headers: { 'Content-Type': 'multipart/form-data' }
        });
  
        await this.addSmplSequence(response.data, file.name);
        this.$toasted.success(`Skeleton file loaded: ${file.name}`);
      } catch (error) {
        console.error('Error processing skeleton file:', error);
        let errorMessage = `Failed to load skeleton file: ${file.name}`;
        if (error.response && error.response.data) {
          const detail = error.response.data.detail || error.response.data.message || JSON.stringify(error.response.data);
          console.error('Backend error details:', detail);
          errorMessage += ` - ${detail}`;
        }
        this.$toasted.error(errorMessage);
      }
    },
    async processIntrinsicsFile(file) {
      try {
        // Send to backend to parse the intrinsics/extrinsics pickle file
        const formData = new FormData();
        formData.append('intrinsics_file', file);
        
        const response = await axiosInstance.post('/api/smpl/extract-intrinsics', formData, {
          headers: { 'Content-Type': 'multipart/form-data' }
        });
        
        const data = response.data;
        
        // Store camera parameters for video plane positioning
        if (data.intrinsicMat) {
          this.cameraIntrinsics = this.normalizeMatrix3x3(data.intrinsicMat);
        }
        if (data.distortion) {
          this.cameraDistortion = this.flattenNumericArray(data.distortion);
        }
        if (data.imageSize) {
          this.cameraImageSize = this.normalizeImageSize(data.imageSize);
        }
        
        // Store extrinsics for video plane positioning (use a special key for standalone intrinsics)
        if (!this.cameraExtrinsicsMap) {
          this.cameraExtrinsicsMap = {};
        }
        if (data.cam_R && data.cam_T) {
          // Convert cam_T: check if it needs unit conversion from mm to meters
          let cam_T_converted = this.toPlainNumeric(data.cam_T);
          let cam_T_magnitude = 0;
          let unit_conversion_applied = false;
          
          if (cam_T_converted) {
            // Calculate magnitude of cam_T to detect if it's in mm (typically > 100 for mm, < 10 for meters)
            if (Array.isArray(cam_T_converted)) {
              if (Array.isArray(cam_T_converted[0])) {
                // Per-frame: [[x,y,z], [x,y,z], ...]
                const first = cam_T_converted[0];
                cam_T_magnitude = Math.sqrt(first[0]*first[0] + first[1]*first[1] + first[2]*first[2]);
              } else {
                // Single frame: [x, y, z]
                cam_T_magnitude = Math.sqrt(cam_T_converted[0]*cam_T_converted[0] + 
                                           cam_T_converted[1]*cam_T_converted[1] + 
                                           cam_T_converted[2]*cam_T_converted[2]);
              }
            }
            
            // If magnitude suggests millimeters (> 50), convert to meters
            if (cam_T_magnitude > 50) {
              unit_conversion_applied = true;
              if (Array.isArray(cam_T_converted[0])) {
                // Per-frame
                cam_T_converted = cam_T_converted.map(frame => 
                  frame.map(val => val / 1000)
                );
              } else {
                // Single frame
                cam_T_converted = cam_T_converted.map(val => val / 1000);
              }
            }
          }
          
          this.cameraExtrinsicsMap['standalone_intrinsics'] = {
            cam_R: this.toPlainNumeric(data.cam_R),
            cam_T: cam_T_converted
          };
          this.videoPlaneWidthLockedByUser = false;
          this.videoPlaneBaseWidth = null;
          this.videoPlaneDistanceLockedByUser = false;
          this.videoPlaneFrameCache = null;
          console.log('Stored camera parameters from intrinsics file:', file.name, {
            cam_T_magnitude_original: cam_T_magnitude.toFixed(2),
            unit_conversion_applied
          });
          this.$toasted.success(`Camera parameters loaded from ${file.name}${unit_conversion_applied ? ' (converted from mm to m)' : ''}`);
          
          // Update video plane if it's visible and video is loaded
          if (this.videoPlaneSettings.visible && this.videoFile) {
            this.$nextTick(() => {
              this.updateVideoPlaneGeometry();
              this.updateVideoPlaneTransform();
            });
          }
        }
      } catch (error) {
        console.error('Error processing intrinsics file:', error);
        let errorMessage = `Failed to load intrinsics file: ${file.name}`;
        if (error.response && error.response.data) {
          const detail = error.response.data.detail || error.response.data.message || JSON.stringify(error.response.data);
          console.error('Backend error details:', detail);
          errorMessage += ` - ${detail}`;
        }
        this.$toasted.error(errorMessage);
      }
    },
    async addSmplSequence(sequenceData, originalFileName) {
      if (!sequenceData) {
        console.warn('Empty SMPL sequence data received.');
        return;
      }
  
      const frameCount = sequenceData.frame_count || sequenceData.frameCount || (Array.isArray(sequenceData.time) ? sequenceData.time.length : 0);
      const vertexCount = sequenceData.vertex_count || sequenceData.vertexCount || 0;
      const jointCount = sequenceData.joint_count || sequenceData.jointCount || 24;
      const fps = sequenceData.fps || this.frameRate || 60;
      const timeArray = Array.isArray(sequenceData.time) && sequenceData.time.length === frameCount
        ? sequenceData.time
        : this.generateTimeArray(frameCount, fps);
      const verticesArray = sequenceData.vertices && sequenceData.vertices.length > 0 
        ? this.decodeBase64ToFloat32(sequenceData.vertices) 
        : null;
      const jointsArray = sequenceData.joints ? this.decodeBase64ToFloat32(sequenceData.joints) : null;
      let projectedFramesBuffer = null;
      let projectedFrameList = null;
      let projectedShape = null;
      if (Array.isArray(sequenceData.projected_shape)) {
        projectedShape = sequenceData.projected_shape.map(value => Number(value));
      }
      if (sequenceData.projected_joints && projectedShape && projectedShape.length === 3) {
        const [projectedFrameCount, projectedJointCount, projectedDims] = projectedShape;
        const projectedFlat = this.decodeBase64ToFloat32(sequenceData.projected_joints);
        const expectedLength = projectedFrameCount * projectedJointCount * projectedDims;
        if (
          projectedFlat &&
          projectedDims === 2 &&
          expectedLength === projectedFlat.length &&
          projectedFrameCount === frameCount &&
          projectedJointCount === jointCount
        ) {
          projectedFramesBuffer = projectedFlat;
          const frameStride = projectedJointCount * projectedDims;
          projectedFrameList = new Array(projectedFrameCount);
          for (let frame = 0; frame < projectedFrameCount; frame++) {
            projectedFrameList[frame] = projectedFlat.subarray(frame * frameStride, (frame + 1) * frameStride);
          }
        } else if (projectedFlat) {
          console.warn('SMPL projected joint payload shape mismatch. Overlay disabled.', {
            projectedFrameCount,
            projectedJointCount,
            projectedDims,
            expectedLength,
            actualLength: projectedFlat.length,
            frameCount,
            jointCount
          });
        }
      }
  
      // Handle skeleton-only sequences (no vertices)
      const isSkeletonOnly = !verticesArray || verticesArray.length === 0 || !vertexCount;
      
      let geometry = null;
      let positionAttribute = null;
      let mesh = null;
      
      if (!isSkeletonOnly) {
      const initialPositions = verticesArray.slice(0, vertexCount * 3);
        positionAttribute = new THREE.Float32BufferAttribute(initialPositions, 3);
        geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', positionAttribute);
      if (sequenceData.faces && sequenceData.faces.length) {
        let facesArray = sequenceData.faces;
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
      // Always use MeshPhongMaterial - lighting mode is controlled by light intensities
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
      } else {
        // For skeleton-only, we still need joints
        if (!jointsArray || jointsArray.length === 0) {
          console.warn('No joints data found in skeleton sequence.');
          return;
        }
      }
  
      const sequenceId = this.nextSmplSequenceId++;
      const skeletonEdges = Array.isArray(sequenceData.skeleton_edges) && sequenceData.skeleton_edges.length > 0
        ? sequenceData.skeleton_edges
        : SMPL_SKELETON_EDGES;
  
      // For skeleton-only sequences, create skeleton visualization but don't auto-enable it
      // Skeleton lines can be enabled manually if needed
      let skeleton = null;
      let skeletonAttribute = null;
      
      // Create skeleton visualization for skeleton-only sequences (but don't auto-show)
      if (isSkeletonOnly && jointsArray && skeletonEdges.length > 0) {
        const skeletonGeometry = new THREE.BufferGeometry();
        skeletonAttribute = new THREE.Float32BufferAttribute(new Float32Array(skeletonEdges.length * 2 * 3), 3);
        skeletonGeometry.setAttribute('position', skeletonAttribute);
        const skeletonMaterial = new THREE.LineBasicMaterial({ color: 0xffb04a });
        skeleton = new THREE.LineSegments(skeletonGeometry, skeletonMaterial);
      }
      
      // Previously enabled skeleton rendering:
      // if (jointsArray && skeletonEdges.length > 0) {
      //   const skeletonGeometry = new THREE.BufferGeometry();
      //   skeletonAttribute = new THREE.Float32BufferAttribute(new Float32Array(skeletonEdges.length * 2 * 3), 3);
      //   skeletonGeometry.setAttribute('position', skeletonAttribute);
      //   const skeletonMaterial = new THREE.LineBasicMaterial({ color: 0xffb04a });
      //   skeleton = new THREE.LineSegments(skeletonGeometry, skeletonMaterial);
      // }
  
      const colorIndex = this.smplSequences.length % this.colors.length;
      const baseColor = this.colors[colorIndex] ? this.colors[colorIndex].clone() : new THREE.Color(0xd3d3d3);
  
      const sequence = {
        id: sequenceId,
        name: sequenceData.name || originalFileName || (isSkeletonOnly ? `Skeleton Sequence ${sequenceId}` : `SMPL Sequence ${sequenceId}`),
        fileName: originalFileName,
        gender: sequenceData.gender || 'neutral',
        vertexCount,
        jointCount,
        frameCount,
        fps,
        time: timeArray,
        faces: sequenceData.faces || [],
        vertices: verticesArray,
        joints: jointsArray,
        frameStride: vertexCount * 3,
        jointStride: jointsArray ? jointCount * 3 : 0,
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
        showSkeleton: isSkeletonOnly, // Enable skeleton display for skeleton-only sequences (they have no mesh)
        lastRenderedFrame: -1,
        speedMultiplier: 1.0,
        projectedFrames: projectedFrameList || null,
        projectedFramesBuffer,
        projectedFramesShape: projectedShape ? projectedShape.slice() : null,
        projectedImageSize: Array.isArray(sequenceData.projected_image_size)
          ? sequenceData.projected_image_size.map(value => Number(value))
          : (Array.isArray(sequenceData.imageSize) ? sequenceData.imageSize.map(value => Number(value)) : null),
        projectionDirty: !(projectedFrameList || projectedFramesBuffer)
      };
  
      const sceneReady = await this.ensureSceneReady();
      if (!sceneReady) {
        console.error('Unable to prepare scene for SMPL sequence.');
        return;
      }
  
      if (mesh && !this.scene.children.includes(mesh)) {
        this.scene.add(mesh);
      }
      if (skeleton && !this.scene.children.includes(skeleton)) {
        skeleton.visible = sequence.showSkeleton;
        this.scene.add(skeleton);
        skeleton.frustumCulled = false;
      }

      // Store camera parameters from sequence data for video plane positioning
      // Note: We only need cam_R and cam_T for extrinsics (intrinsicMat is optional for plane positioning)
      if (sequenceData.cam_R && sequenceData.cam_T) {
        // Store intrinsics if available
        if (sequenceData.intrinsicMat) {
          const intrinsics = this.normalizeMatrix3x3(sequenceData.intrinsicMat);
          if (intrinsics) {
            this.cameraIntrinsics = intrinsics;
          }
          const distortion = this.flattenNumericArray(sequenceData.distortion);
          if (distortion) {
            this.cameraDistortion = distortion;
          } else if (sequenceData.distortion === null) {
            this.cameraDistortion = null;
          }
          const imageSize = this.normalizeImageSize(sequenceData.imageSize);
          if (imageSize) {
            this.cameraImageSize = imageSize;
          }
        }
        // Store camera extrinsics for video plane positioning
        if (!this.cameraExtrinsicsMap) {
          this.cameraExtrinsicsMap = {};
        }
        // Convert cam_T: check if it needs unit conversion from mm to meters
        let cam_T_converted = this.toPlainNumeric(sequenceData.cam_T);
        let cam_T_magnitude = 0;
        let unit_conversion_applied = false;
        
        if (cam_T_converted) {
          // Calculate magnitude of cam_T to detect if it's in mm (typically > 100 for mm, < 10 for meters)
          if (Array.isArray(cam_T_converted)) {
            if (Array.isArray(cam_T_converted[0])) {
              // Per-frame: [[x,y,z], [x,y,z], ...]
              const first = cam_T_converted[0];
              cam_T_magnitude = Math.sqrt(first[0]*first[0] + first[1]*first[1] + first[2]*first[2]);
            } else {
              // Single frame: [x, y, z]
              cam_T_magnitude = Math.sqrt(cam_T_converted[0]*cam_T_converted[0] + 
                                         cam_T_converted[1]*cam_T_converted[1] + 
                                         cam_T_converted[2]*cam_T_converted[2]);
            }
          }
          
          // If magnitude suggests millimeters (> 50), convert to meters
          if (cam_T_magnitude > 50) {
            unit_conversion_applied = true;
            if (Array.isArray(cam_T_converted[0])) {
              // Per-frame
              cam_T_converted = cam_T_converted.map(frame => 
                frame.map(val => val / 1000)
              );
            } else {
              // Single frame
              cam_T_converted = cam_T_converted.map(val => val / 1000);
            }
          }
        }
        
        this.cameraExtrinsicsMap[sequenceId] = {
          cam_R: this.toPlainNumeric(sequenceData.cam_R),
          cam_T: cam_T_converted
        };
        this.videoPlaneWidthLockedByUser = false;
        this.videoPlaneBaseWidth = null;
        this.videoPlaneDistanceLockedByUser = false;
        this.videoPlaneFrameCache = null;
        console.log('Stored camera extrinsics for sequence:', sequenceId, {
          hasCam_R: !!sequenceData.cam_R,
          hasCam_T: !!sequenceData.cam_T,
          cam_R_type: Array.isArray(sequenceData.cam_R) ? 'array' : typeof sequenceData.cam_R,
          cam_T_type: Array.isArray(sequenceData.cam_T) ? 'array' : typeof sequenceData.cam_T,
          cam_T_magnitude_original: cam_T_magnitude.toFixed(2),
          unit_conversion_applied
        });
        
        // Update video plane if it's visible and video is loaded
        if (this.videoPlaneSettings.visible && this.videoFile) {
          this.$nextTick(() => {
            this.updateVideoPlaneGeometry();
            this.updateVideoPlaneTransform();
          });
        }
      } else {
        console.warn('Missing camera extrinsics in sequence data:', {
          hasCam_R: !!sequenceData.cam_R,
          hasCam_T: !!sequenceData.cam_T,
          sequenceId: sequenceId
        });
      }

      this.smplSequences.push(sequence);
      this.refreshSequenceProjectionValidity(sequence);
      if (!this.activeSubject || this.activeSubject.type !== 'smpl') {
        this.setActiveSubject('smpl', sequence.id);
      }

      if (sequence.mesh) {
      sequence.mesh.visible = sequence.visible;
      }
      if (sequence.skeleton) {
        // For skeleton-only sequences, show skeleton if visible
        sequence.skeleton.visible = sequence.visible && sequence.showSkeleton;
        console.log('Skeleton visibility set:', {
          visible: sequence.visible,
          showSkeleton: sequence.showSkeleton,
          finalVisible: sequence.skeleton.visible,
          isSkeletonOnly,
          skeletonExists: !!sequence.skeleton
        });
      }
  
      if (this.frames.length === 0 || timeArray.length > this.frames.length) {
        this.frames = [...timeArray];
        this.frameRate = fps;
        this.frame = 0;
        if (this.frames.length > 0) {
          this.updateDisplayedTime(0);
        } else {
          this.time = '0.000';
        }
      }
  
      this.updateSmplSequenceFrame(sequence, 0, true);
  
      if (sequence.mesh) {
      if (sequence.mesh.parent) {
        sequence.mesh.parent.updateMatrixWorld(true);
      }
      sequence.mesh.updateMatrixWorld(true);
      }
  
      if (sequence.skeleton) {
        if (sequence.skeleton.parent) {
        sequence.skeleton.parent.updateMatrixWorld(true);
        }
        sequence.skeleton.updateMatrixWorld(true);
      }
  
      if (this.animations.length === 0 && this.smplSequences.length === 1) {
        this.centerCameraOnSmplSequence(sequence);
      }
  
      if (!this.animateLoopStarted) {
        this.animate();
      }
  
      if (!this.playing) {
        this.animateOneFrame();
      } else if (this.renderer && this.scene && this.camera) {
        this.renderer.render(this.scene, this.camera);
      }
      if (this.syncMode !== 'none') {
        this.$nextTick(() => this.applySyncMode());
      }
    },
    generateTimeArray(frameCount, fps) {
      const timeArray = [];
      if (!frameCount || frameCount <= 0) return timeArray;
      const step = fps ? 1 / fps : 1 / this.frameRate;
      for (let i = 0; i < frameCount; i++) {
        timeArray.push(i * step);
      }
      return timeArray;
    },
    getFrameSeconds(frameIndex) {
      const framesLength = Array.isArray(this.frames) ? this.frames.length : 0;
      const safeRate = Number.isFinite(this.frameRate) && this.frameRate > 0 ? this.frameRate : 60;
      if (framesLength === 0) {
        return Number.isFinite(frameIndex) ? frameIndex / safeRate : 0;
      }
      const clampedIndex = Number.isFinite(frameIndex)
        ? Math.min(Math.max(Math.round(frameIndex), 0), framesLength - 1)
        : Math.min(Math.max(this.frame, 0), framesLength - 1);
      const raw = this.frames[clampedIndex];
      if (typeof raw === 'number' && Number.isFinite(raw)) {
        return raw;
      }
      const parsed = parseFloat(raw);
      if (Number.isFinite(parsed)) {
        return parsed;
      }
      return clampedIndex / safeRate;
    },
    updateDisplayedTime(frameIndex = null) {
      const index = frameIndex == null ? this.frame : frameIndex;
      const seconds = this.getFrameSeconds(index);
      this.time = seconds.toFixed(3);
    },
    updateSmplSequenceFrame(sequence, frameIndex, force = false) {
      if (!sequence || frameIndex < 0) return;
      const clampedFrame = Math.min(frameIndex, Math.max(sequence.frameCount - 1, 0));
      if (!force && sequence.lastRenderedFrame === clampedFrame) {
        return;
      }
  
      // Update mesh vertices if mesh exists
      if (sequence.mesh && sequence.vertices && sequence.vertexCount > 0) {
        const start = clampedFrame * sequence.frameStride;
        const end = start + sequence.frameStride;
        if (
          sequence.positionAttribute &&
          end <= sequence.vertices.length &&
          sequence.positionAttribute.array.length >= sequence.frameStride
        ) {
          // Copy into the fixed BufferAttribute array (live stream reallocates vertices each frame).
          sequence.positionAttribute.array.set(sequence.vertices.subarray(start, end));
          sequence.positionAttribute.needsUpdate = true;
          if (sequence.geometry) {
            if (
              sequence.geometry.attributes.position !== sequence.positionAttribute
            ) {
              sequence.geometry.setAttribute('position', sequence.positionAttribute);
            }
            sequence.geometry.computeVertexNormals();
          }
        }
        if (sequence.mesh) {
          sequence.mesh.rotation.copy(sequence.rotation);
          if (sequence.offset) {
            sequence.mesh.position.set(sequence.offset.x, sequence.offset.y, sequence.offset.z);
          }
        }
      }
      
      // Update skeleton position and joints
    if (sequence.skeleton) {
      sequence.skeleton.rotation.copy(sequence.rotation);
      if (sequence.offset) {
        sequence.skeleton.position.set(sequence.offset.x, sequence.offset.y, sequence.offset.z);
      }
    }

      // Update skeleton joints if skeleton exists and joints data is available
      if (sequence.skeleton && sequence.joints && sequence.skeletonAttribute && sequence.skeletonEdges) {
      const jointStart = clampedFrame * sequence.jointStride;
        if (jointStart + sequence.jointStride <= sequence.joints.length) {
      const jointPositions = sequence.joints.subarray(jointStart, jointStart + sequence.jointStride);
        const skeletonArray = sequence.skeletonAttribute.array;
        let offset = 0;
        for (const [parent, child] of sequence.skeletonEdges) {
            if (parent < sequence.jointCount && child < sequence.jointCount) {
          const pIndex = parent * 3;
          const cIndex = child * 3;
              if (pIndex + 2 < jointPositions.length && cIndex + 2 < jointPositions.length) {
          skeletonArray[offset++] = jointPositions[pIndex];
          skeletonArray[offset++] = jointPositions[pIndex + 1];
          skeletonArray[offset++] = jointPositions[pIndex + 2];
          skeletonArray[offset++] = jointPositions[cIndex];
          skeletonArray[offset++] = jointPositions[cIndex + 1];
          skeletonArray[offset++] = jointPositions[cIndex + 2];
              }
            }
        }
        sequence.skeletonAttribute.needsUpdate = true;
        }
      }
  
      sequence.lastRenderedFrame = clampedFrame;
    },
    toggleSmplSequenceVisibility(sequenceId) {
      const sequence = this.smplSequences.find(seq => seq.id === sequenceId);
      if (!sequence) return;
      sequence.visible = !sequence.visible;
      if (sequence.mesh) {
        sequence.mesh.visible = sequence.visible;
      }
      if (sequence.skeleton) {
        sequence.skeleton.visible = sequence.visible && sequence.showSkeleton;
      }
      if (this.renderer && this.scene && this.camera) {
        this.renderer.render(this.scene, this.camera);
      }
    },
    setSmplSequencePlayable(sequenceId, value) {
      const sequence = this.smplSequences.find(seq => seq.id === sequenceId);
      if (!sequence) return;
      sequence.playable = value;
    },
    setSmplSequenceColor(sequenceId, colorValue) {
      const sequence = this.smplSequences.find(seq => seq.id === sequenceId);
      if (!sequence) return;
  
      let targetColor;
      if (colorValue === 'original' && sequence.baseColor) {
        targetColor = sequence.baseColor.clone();
      } else {
        targetColor = new THREE.Color(colorValue);
      }
  
      sequence.color = targetColor.clone();
      if (sequence.mesh && sequence.mesh.material) {
        sequence.mesh.material.color.copy(targetColor);
        sequence.mesh.material.needsUpdate = true;
      }
      if (this.renderer && this.scene && this.camera) {
        this.renderer.render(this.scene, this.camera);
      }
    },
    updateSmplSequenceColor(sequenceId, colorValue) {
      const sequence = this.smplSequences.find(seq => seq.id === sequenceId);
      if (!sequence) return;
  
      // Handle both string colors and Vuetify color objects
      let targetColor;
      if (typeof colorValue === 'string') {
        targetColor = new THREE.Color(colorValue);
      } else if (colorValue.hex) {
        targetColor = new THREE.Color(colorValue.hex);
      } else {
        targetColor = new THREE.Color(colorValue.r / 255, colorValue.g / 255, colorValue.b / 255);
      }
  
      sequence.color = targetColor.clone();
      if (sequence.mesh && sequence.mesh.material) {
        sequence.mesh.material.color.copy(targetColor);
        sequence.mesh.material.needsUpdate = true;
      }
      if (this.renderer && this.scene && this.camera) {
        this.renderer.render(this.scene, this.camera);
      }
    },
    updateSmplOpacity(sequenceId, opacity) {
      const sequence = this.smplSequences.find(seq => seq.id === sequenceId);
      if (!sequence) return;
      
      sequence.opacity = opacity;
      if (sequence.mesh && sequence.mesh.material) {
        sequence.mesh.material.opacity = opacity;
        sequence.mesh.material.transparent = opacity < 1;
        sequence.mesh.material.needsUpdate = true;
      }
      if (this.renderer && this.scene && this.camera) {
        this.renderer.render(this.scene, this.camera);
      }
    },
    toggleSmplSkeleton(sequenceId) {
      const sequence = this.smplSequences.find(seq => seq.id === sequenceId);
      if (!sequence || !sequence.skeleton) return;
      sequence.showSkeleton = !sequence.showSkeleton;
      sequence.skeleton.visible = sequence.visible && sequence.showSkeleton;
      if (this.renderer && this.scene && this.camera) {
        this.renderer.render(this.scene, this.camera);
      }
      if (this.isActiveSubject('smpl', sequenceId)) {
        this.drawProjectedSkeleton();
      }
    },
    setActiveSubject(type, identifier) {
      if (type === 'smpl') {
        const sequence = this.smplSequences.find(seq => seq.id === identifier);
        if (!sequence) {
          return;
        }
        this.activeSubject = { type: 'smpl', id: identifier };
        this.refreshSequenceProjectionValidity(sequence);
        this.$nextTick(() => this.drawProjectedSkeleton());
        return;
      }
      if (type === 'animation') {
        if (typeof identifier === 'number' && this.animations[identifier]) {
          this.activeSubject = { type: 'animation', index: identifier };
        }
      }
    },
    isActiveSubject(type, identifier) {
      if (!this.activeSubject) return false;
      if (this.activeSubject.type !== type) return false;
      if (type === 'smpl') {
        return this.activeSubject.id === identifier;
      }
      if (type === 'animation') {
        return this.activeSubject.index === identifier;
      }
      return false;
    },
    resolveActiveSubject() {
      if (this.activeSubject) {
        if (this.activeSubject.type === 'smpl') {
          const sequence = this.smplSequences.find(seq => seq.id === this.activeSubject.id);
          if (sequence) {
            return { type: 'smpl', sequence };
          }
        } else if (this.activeSubject.type === 'animation') {
          const animation = this.animations[this.activeSubject.index];
          if (animation) {
            return { type: 'animation', animation, index: this.activeSubject.index };
          }
        }
      }
      if (this.smplSequences.length > 0) {
        const first = this.smplSequences[0];
        this.activeSubject = { type: 'smpl', id: first.id };
        return { type: 'smpl', sequence: first };
      }
      if (this.animations.length > 0) {
        this.activeSubject = { type: 'animation', index: 0 };
        return { type: 'animation', animation: this.animations[0], index: 0 };
      }
      return null;
    },
    centerCameraOnSmplSequence(sequence) {
      if (!sequence || !sequence.mesh || !this.camera || !this.controls) return;
  
      // Ensure mesh has updated its geometry bounds
      sequence.mesh.geometry.computeBoundingBox();
      
      // Force update matrix to ensure bounding box is calculated in world space
      if (sequence.mesh.parent) {
        sequence.mesh.parent.updateMatrixWorld(true);
      }
      sequence.mesh.updateMatrixWorld(true);
  
      const boundingBox = new THREE.Box3().setFromObject(sequence.mesh);
      const center = new THREE.Vector3();
      boundingBox.getCenter(center);
  
      const size = new THREE.Vector3();
      boundingBox.getSize(size);
      const maxDim = Math.max(size.x, size.y, size.z);
  
      const fov = this.camera.fov * (Math.PI / 180);
      const distance = Math.max(Math.abs(maxDim / Math.sin(fov / 2)) * 1.5, 1.0);
      const direction = new THREE.Vector3(1, 1, 1).normalize();
      const position = center.clone().add(direction.multiplyScalar(distance));
  
      this.camera.position.copy(position);
      this.camera.lookAt(center);
      this.controls.target.copy(center);
      this.controls.update();
  
      if (this.renderer && this.scene && this.camera) {
        this.renderer.render(this.scene, this.camera);
      }
    },
    removeSmplSequence(sequenceId) {
      const index = this.smplSequences.findIndex(seq => seq.id === sequenceId);
      if (index === -1) return;
  
      const sequence = this.smplSequences[index];
      if (sequence.mesh) {
        this.scene.remove(sequence.mesh);
        sequence.mesh.geometry.dispose();
        if (Array.isArray(sequence.mesh.material)) {
          sequence.mesh.material.forEach(mat => mat.dispose && mat.dispose());
        } else if (sequence.mesh.material && sequence.mesh.material.dispose) {
          sequence.mesh.material.dispose();
        }
      }
    if (sequence.skeleton) {
      this.scene.remove(sequence.skeleton);
      sequence.skeleton.geometry.dispose();
      sequence.skeleton.material.dispose();
    }

    this.smplSequences.splice(index, 1);

    if (this.animations.length === 0 && this.smplSequences.length === 0) {
      this.frames = [];
      this.frame = 0;
      this.time = '0.000';
    }
    if (this.activeSubject && this.activeSubject.type === 'smpl' && this.activeSubject.id === sequenceId) {
      if (this.smplSequences.length > 0) {
        const fallback = this.smplSequences[Math.min(index, this.smplSequences.length - 1)];
        this.setActiveSubject('smpl', fallback.id);
      } else {
        this.activeSubject = null;
        this.clearProjectionCanvas();
      }
    }

    if (this.renderer && this.scene && this.camera) {
      this.renderer.render(this.scene, this.camera);
    }
    this.drawProjectedSkeleton();
    },
    updateSmplOffset(sequenceId, axis, value) {
      const sequence = this.smplSequences.find(seq => seq.id === sequenceId);
      if (!sequence || !sequence.offset) return;
      const numericValue = parseFloat(value);
      if (!Number.isFinite(numericValue)) {
        return;
      }
      sequence.offset[axis] = numericValue;
      if (sequence.mesh) {
        sequence.mesh.position.set(sequence.offset.x, sequence.offset.y, sequence.offset.z);
      }
      if (sequence.skeleton) {
        sequence.skeleton.position.set(sequence.offset.x, sequence.offset.y, sequence.offset.z);
      }
      if (this.renderer && this.scene && this.camera) {
        this.renderer.render(this.scene, this.camera);
      }
    this.refreshSequenceProjectionValidity(sequence);
    this.drawProjectedSkeleton();
  },
  handleSubjectNudge(code, event) {
    if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(code)) {
      return false;
    }
    event.preventDefault();
    const baseStep = (event.ctrlKey || event.metaKey) ? 0.05 : 0.02;
    switch (code) {
      case 'ArrowUp':
        this.nudgeActiveSubject('y', baseStep);
        return true;
      case 'ArrowDown':
        this.nudgeActiveSubject('y', -baseStep);
        return true;
      case 'ArrowLeft':
        this.nudgeActiveSubject('x', -baseStep);
        return true;
      case 'ArrowRight':
        this.nudgeActiveSubject('x', baseStep);
        return true;
      default:
        return false;
    }
  },
  nudgeActiveSubject(axis, delta) {
    const subject = this.resolveActiveSubject();
    if (!subject || subject.type !== 'smpl') {
      return false;
    }
    const sequence = subject.sequence;
    if (!sequence) {
      return false;
    }
    if (!sequence.offset) {
      sequence.offset = new THREE.Vector3(0, 0, 0);
    }
    const nextValue = parseFloat(((sequence.offset[axis] || 0) + delta).toFixed(4));
    this.updateSmplOffset(sequence.id, axis, nextValue);
    return true;
  },
  debouncedUpdateSmplOffset(sequenceId, axis, value) {
    if (this.offsetUpdateTimers[`smpl_${sequenceId}_${axis}`]) {
      clearTimeout(this.offsetUpdateTimers[`smpl_${sequenceId}_${axis}`]);
    }
      this.offsetUpdateTimers[`smpl_${sequenceId}_${axis}`] = setTimeout(() => {
        this.updateSmplOffset(sequenceId, axis, value);
      }, 100);
    },
    updateSmplRotation(sequenceId, axis, value) {
      const sequence = this.smplSequences.find(seq => seq.id === sequenceId);
      if (!sequence || !sequence.rotation) return;
      const radians = (parseFloat(value) * Math.PI) / 180;
      sequence.rotation[axis] = radians;
      if (sequence.lastRenderedFrame >= 0) {
        this.updateSmplSequenceFrame(sequence, sequence.lastRenderedFrame, true);
      }
      if (this.renderer && this.scene && this.camera) {
        this.renderer.render(this.scene, this.camera);
      }
      this.refreshSequenceProjectionValidity(sequence);
      this.drawProjectedSkeleton();
    },
    debouncedUpdateSmplRotation(sequenceId, axis, value) {
      const key = `smpl_${sequenceId}_${axis}`;
      if (this.rotationUpdateTimers[key]) {
        clearTimeout(this.rotationUpdateTimers[key]);
      }
      this.rotationUpdateTimers[key] = setTimeout(() => {
        this.updateSmplRotation(sequenceId, axis, value);
      }, 100);
    },
    openSmplRotationDialog(sequenceId) {
      this.$set(this.smplRotationDialogs, sequenceId, true);
    },
    resetSmplRotation(sequenceId) {
      const sequence = this.smplSequences.find(seq => seq.id === sequenceId);
      if (!sequence || !sequence.rotation) return;
      sequence.rotation.set(0, 0, 0, 'XYZ');
      if (sequence.mesh) {
        sequence.mesh.rotation.set(0, 0, 0);
      }
      if (this.renderer && this.scene && this.camera) {
        this.renderer.render(this.scene, this.camera);
      }
      this.refreshSequenceProjectionValidity(sequence);
      this.drawProjectedSkeleton();
    },
    updateAnimationSpeed(index) {
      // Just ensure the speedMultiplier is valid
      if (!this.animations[index]) return;
      if (!this.animations[index].speedMultiplier || this.animations[index].speedMultiplier < 0.1) {
        this.animations[index].speedMultiplier = 0.1;
      } else if (this.animations[index].speedMultiplier > 5) {
        this.animations[index].speedMultiplier = 5;
      }
    },
    updateSmplSpeed(sequenceId) {
      const sequence = this.smplSequences.find(seq => seq.id === sequenceId);
      if (!sequence) return;
      // Ensure the speedMultiplier is valid
      if (!sequence.speedMultiplier || sequence.speedMultiplier < 0.1) {
        sequence.speedMultiplier = 0.1;
      } else if (sequence.speedMultiplier > 5) {
        sequence.speedMultiplier = 5;
      }
    },
  },
}
