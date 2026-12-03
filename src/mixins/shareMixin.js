import * as THREE from 'three'
import {
  compressAnimationData,
  decompressAnimationData,
  compressShareData,
} from '@/util/shareCompression.js'

export default {
  methods: {
    async openShareDialog() {
      this.showShareDialog = true;
      this.loadingInitialShare = true;
      try {
        await this.generateShareUrl();
      } finally {
        this.loadingInitialShare = false;
      }
    },
  
    async generateShareUrl() {
      this.generatingShareUrl = true;
      try {
        const shareData = this.getShareData();
        const compressed = compressShareData(shareData);
        const baseUrl = window.location.origin + window.location.pathname;
  
        // If the compressed data is still too large, use hash-based storage
        if (compressed.length > 1000) {
          // Only generate a new shareId if one doesn't already exist
          if (!this.shareId) {
            this.shareId = this.generateShareId();
          }
          await this.storeShareData(this.shareId, shareData);
          this.shareUrl = `${baseUrl}?shareId=${this.shareId}`;
        } else {
          this.shareUrl = `${baseUrl}?share=${compressed}`;
        }
  
        this.shareUrlSize = this.shareUrl.length;
      } catch (error) {
        console.error('Error generating share URL:', error);
        this.$toasted.error('Failed to generate share URL');
      } finally {
        this.generatingShareUrl = false;
      }
    },
  
    generateShareId() {
      // Generate a short, unique ID
      const timestamp = Date.now().toString(36);
      const random = Math.random().toString(36).substr(2, 5);
      return `${timestamp}${random}`;
    },
  
    async storeShareData(shareId, data) {
      try {
        if (!shareId || !data) {
          throw new Error('shareId and data are required');
        }

        // Try cloud storage first
        const response = await fetch('https://opencap-share-backend.onrender.com/api/share', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ shareId, data })
        });
  
        if (response.ok) {
          const result = await response.json();
          if (result.success) {
            console.log(`Stored share data in cloud with ID: ${shareId}`);
            return;
          } else {
            throw new Error('Server returned unsuccessful response');
          }
        } else {
          // Parse error response
          let errorMessage = 'Failed to store share data';
          try {
            const errorData = await response.json();
            errorMessage = errorData.error || errorData.details || errorMessage;
            console.error('Server error:', errorData);
          } catch (e) {
            console.error('Failed to parse error response:', e);
          }
          
          // Fallback to localStorage if cloud fails
          console.warn('Cloud storage failed, falling back to localStorage:', errorMessage);
          const shareKey = `opencap_share_${shareId}`;
          localStorage.setItem(shareKey, JSON.stringify(data));
          console.log(`Stored share data locally with ID: ${shareId}`);
          return;
        }
  
      } catch (error) {
        console.error('Error storing share data:', error);
        // Final fallback to localStorage
        try {
          const shareKey = `opencap_share_${shareId}`;
          localStorage.setItem(shareKey, JSON.stringify(data));
          console.log(`Fallback: Stored share data locally with ID: ${shareId}`);
        } catch (localError) {
          console.error('Failed to store in localStorage:', localError);
          throw new Error('Failed to store share data in both cloud and local storage');
        }
      }
    },
  
    async loadShareData(shareId) {
      try {
        if (!shareId) {
          throw new Error('Share ID is required');
        }

        // Try cloud storage first
        const response = await fetch(`https://opencap-share-backend.onrender.com/api/share/${shareId}`);
  
        if (response.ok) {
          const result = await response.json();
          if (result.success && result.data) {
            console.log(`Loaded share data from cloud with ID: ${shareId}`);
            return result.data;
          } else {
            throw new Error('Invalid response format from server');
          }
        } else {
          // Parse error response
          let errorMessage = 'Share not found';
          try {
            const errorData = await response.json();
            errorMessage = errorData.error || errorMessage;
          } catch (e) {
            // If response is not JSON, use status text
            errorMessage = response.statusText || errorMessage;
          }
          
          // Only fallback to localStorage if it's a 404 (not found)
          if (response.status === 404) {
            console.warn('Cloud data not found, trying localStorage');
            const shareKey = `opencap_share_${shareId}`;
            const storedData = localStorage.getItem(shareKey);
            if (storedData) {
              console.log(`Loaded share data from localStorage with ID: ${shareId}`);
              return JSON.parse(storedData);
            }
          }
          
          throw new Error(errorMessage);
        }
  
      } catch (error) {
        console.error('Error loading share data:', error);
        // Re-throw with more context
        if (error.message) {
          throw error;
        }
        throw new Error('Invalid or expired share ID');
      }
    },
  
    getShareData() {
      // Only include essential animation data - no settings by default
      const data = {
        animations: this.animations.map(anim => ({
          data: compressAnimationData(anim.data),
          trialName: anim.trialName,
          fileName: anim.fileName,
          offset: [anim.offset.x, anim.offset.y, anim.offset.z], // Use array instead of object
          rotation: anim.rotation ? {
            x: THREE.Math.radToDeg(anim.rotation.x),
            y: THREE.Math.radToDeg(anim.rotation.y),
            z: THREE.Math.radToDeg(anim.rotation.z)
          } : { x: 0, y: 0, z: 0 }
        })),
        smplSequences: this.smplSequences.map(seq => ({
          name: seq.name,
          fileName: seq.fileName,
          gender: seq.gender,
          frame_count: seq.frameCount,
          vertex_count: seq.vertexCount,
          joint_count: seq.jointCount,
          fps: seq.fps,
          time: seq.time,
          faces: seq.faces || [],
          vertices: seq.vertices ? this.encodeFloat32ToBase64(seq.vertices) : '',
          joints: seq.joints ? this.encodeFloat32ToBase64(seq.joints) : '',
          skeleton_edges: seq.skeletonEdges || [],
          offset: [seq.offset.x, seq.offset.y, seq.offset.z],
          rotation: seq.rotation ? {
            x: THREE.Math.radToDeg(seq.rotation.x),
            y: THREE.Math.radToDeg(seq.rotation.y),
            z: THREE.Math.radToDeg(seq.rotation.z)
          } : { x: 0, y: 0, z: 0 },
          color: seq.color ? seq.color.getHex() : null,
          opacity: seq.opacity !== undefined ? seq.opacity : 1.0,
          visible: seq.visible !== undefined ? seq.visible : true,
          playable: seq.playable !== undefined ? seq.playable : true,
          showSkeleton: seq.showSkeleton !== undefined ? seq.showSkeleton : false,
          speedMultiplier: seq.speedMultiplier !== undefined ? seq.speedMultiplier : 1.0,
          projected_joints: seq.projectedFramesBuffer ? this.encodeFloat32ToBase64(seq.projectedFramesBuffer) : null,
          projected_shape: seq.projectedFramesShape || null,
          projected_image_size: seq.projectedImageSize || null
        })),
        forces: this.forcesDatasets,
        markers: this.markersDatasets
      };
  
      // Only include optional data if specifically requested
      if (this.shareSettings.includeCamera && this.camera) {
        data.camera = {
          position: {
            x: this.camera.position.x,
            y: this.camera.position.y,
            z: this.camera.position.z
          },
          target: {
            x: this.controls?.target.x || 0,
            y: this.controls?.target.y || 0,
            z: this.controls?.target.z || 0
          }
        };
      }
  
      if (this.shareSettings.includeColors) {
        data.colors = this.colors.map(color => color.getHex());
        data.alphaValues = [...this.alphaValues];
      }
  
      if (this.shareSettings.includeCurrentFrame) {
        data.currentFrame = this.frame;
      }
  
      // Include timelapse data if timelapse mode is enabled and there are timelapse meshes
      if (this.timelapseMode && Object.keys(this.timelapseMeshes).length > 0) {
        data.timelapse = {
          enabled: true,
          interval: this.timelapseInterval,
          opacity: this.timelapseOpacity,
          meshes: Object.values(this.timelapseMeshes).map(({mesh, frame, animIndex, body, geom}) => {
            return {
              frame: frame,
              animIndex: animIndex,
              body: body,
              geom: geom,
              position: [mesh.position.x, mesh.position.y, mesh.position.z],
              rotation: [mesh.quaternion.x, mesh.quaternion.y, mesh.quaternion.z, mesh.quaternion.w],
              scale: [mesh.scale.x, mesh.scale.y, mesh.scale.z]
            };
          })
        };
      }
  
      return data;
    },
  
    async loadSharedVisualization(shareData) {
      try {
        console.log('Loading shared visualization:', shareData);
  
        // Set up the trial structure
        this.trial = { results: [] };
        this.animations = [];
        this.meshes = {};
  
        // Load animations from shared data
        for (let i = 0; i < shareData.animations.length; i++) {
          const animData = shareData.animations[i];
  
          // Decompress animation data if it's in compressed format
          const decompressedData = animData.data.t ?
            decompressAnimationData(animData.data) :
            animData.data;
  
          // Handle both old and new offset formats
          const offset = Array.isArray(animData.offset) ?
            new THREE.Vector3(animData.offset[0] || 0, animData.offset[1] || 0, animData.offset[2] || 0) :
            new THREE.Vector3(
              animData.offset?.x || 0,
              animData.offset?.y || 0,
              animData.offset?.z || 0
            );
  
          this.animations.push({
            data: decompressedData,
            trialName: animData.trialName,
            fileName: animData.fileName,
            offset: offset,
            rotation: new THREE.Euler(
              THREE.Math.degToRad(animData.rotation?.x || 0),
              THREE.Math.degToRad(animData.rotation?.y || 0),
              THREE.Math.degToRad(animData.rotation?.z || 0),
              'XYZ'
            ),
            calculatedFps: this.calculateFrameRate(decompressedData.time),
            visible: true, // Default to visible
            playable: true // Default to playable
          });
  
          this.initializeAlphaValue(i);
          // Ensure all color arrays are synchronized when adding new animations
          this.ensureColorArraysSync();
        }
  
        // Load SMPL sequences from shared data
        if (shareData.smplSequences && Array.isArray(shareData.smplSequences)) {
          for (let i = 0; i < shareData.smplSequences.length; i++) {
            const seqData = shareData.smplSequences[i];
            
            // Prepare sequence data in the format expected by addSmplSequence
            const sequenceData = {
              name: seqData.name,
              frame_count: seqData.frame_count,
              vertex_count: seqData.vertex_count,
              joint_count: seqData.joint_count,
              fps: seqData.fps,
              time: seqData.time,
              faces: seqData.faces || [],
              vertices: seqData.vertices || '',
              joints: seqData.joints || '',
              skeleton_edges: seqData.skeleton_edges || [],
              gender: seqData.gender || 'neutral',
              projected_joints: seqData.projected_joints || null,
              projected_shape: seqData.projected_shape || null,
              projected_image_size: seqData.projected_image_size || seqData.projected_imageSize || null
            };
            
            // Load the SMPL sequence
            await this.addSmplSequence(sequenceData, seqData.fileName || seqData.name);
            
            // Apply offset, rotation, color, and other properties after loading
            const loadedSequence = this.smplSequences[this.smplSequences.length - 1];
            if (loadedSequence) {
              // Apply offset
              if (Array.isArray(seqData.offset)) {
                loadedSequence.offset.set(seqData.offset[0] || 0, seqData.offset[1] || 0, seqData.offset[2] || 0);
              } else if (seqData.offset) {
                loadedSequence.offset.set(seqData.offset.x || 0, seqData.offset.y || 0, seqData.offset.z || 0);
              }
              
              // Apply rotation
              if (seqData.rotation) {
                const rotX = seqData.rotation.x !== undefined ? THREE.Math.degToRad(seqData.rotation.x) : 0;
                const rotY = seqData.rotation.y !== undefined ? THREE.Math.degToRad(seqData.rotation.y) : 0;
                const rotZ = seqData.rotation.z !== undefined ? THREE.Math.degToRad(seqData.rotation.z) : 0;
                loadedSequence.rotation.set(rotX, rotY, rotZ);
              }
              
              // Apply color
              if (seqData.color !== undefined && seqData.color !== null) {
                loadedSequence.color.setHex(seqData.color);
                loadedSequence.baseColor.setHex(seqData.color);
                loadedSequence.displayColor = this.formatColor(loadedSequence.color);
                if (loadedSequence.mesh && loadedSequence.mesh.material) {
                  loadedSequence.mesh.material.color.setHex(seqData.color);
                }
              }
              
              // Apply opacity
              if (seqData.opacity !== undefined) {
                loadedSequence.opacity = seqData.opacity;
                if (loadedSequence.mesh && loadedSequence.mesh.material) {
                  loadedSequence.mesh.material.opacity = seqData.opacity;
                  loadedSequence.mesh.material.transparent = seqData.opacity < 1.0;
                }
              }
              
              // Apply visibility and playability
              if (seqData.visible !== undefined) {
                loadedSequence.visible = seqData.visible;
                if (loadedSequence.mesh) {
                  loadedSequence.mesh.visible = seqData.visible;
                }
                if (loadedSequence.skeleton) {
                  loadedSequence.skeleton.visible = seqData.visible && loadedSequence.showSkeleton;
                }
              }
              
              if (seqData.playable !== undefined) {
                loadedSequence.playable = seqData.playable;
              }
              
              if (seqData.showSkeleton !== undefined) {
                loadedSequence.showSkeleton = seqData.showSkeleton;
                if (loadedSequence.skeleton) {
                  loadedSequence.skeleton.visible = loadedSequence.visible && seqData.showSkeleton;
                }
              }
              
              if (seqData.speedMultiplier !== undefined) {
                loadedSequence.speedMultiplier = seqData.speedMultiplier;
              }
              
              // Update mesh position and rotation
              if (loadedSequence.mesh) {
                loadedSequence.mesh.position.copy(loadedSequence.offset);
                loadedSequence.mesh.rotation.copy(loadedSequence.rotation);
              }
              if (loadedSequence.skeleton) {
                loadedSequence.skeleton.position.copy(loadedSequence.offset);
                loadedSequence.skeleton.rotation.copy(loadedSequence.rotation);
              }
            }
          }
        }

        // Load forces and markers if they exist
        if (shareData.forces) {
          this.forcesDatasets = shareData.forces;
        }
        if (shareData.markers) {
          this.markersDatasets = shareData.markers;
        }

        // Set frames from first animation or SMPL sequence
        if (this.animations.length > 0) {
          this.frames = this.animations[0].data.time;
          this.frameRate = this.animations[0].calculatedFps;
          console.log(`[loadSharedVisualization] Frames setup - Total frames: ${this.frames.length}, Frame rate: ${this.frameRate}, Current frame: ${this.frame}`);
          console.log(`[loadSharedVisualization] First few frames:`, this.frames.slice(0, 5));
          console.log(`[loadSharedVisualization] Last few frames:`, this.frames.slice(-5));
        } else if (this.smplSequences.length > 0 && this.smplSequences[0].time) {
          this.frames = [...this.smplSequences[0].time];
          this.frameRate = this.smplSequences[0].fps || 60;
          this.frame = 0;
          console.log(`[loadSharedVisualization] Frames setup from SMPL - Total frames: ${this.frames.length}, Frame rate: ${this.frameRate}`);
        }
  
        // Apply shared settings
        if (shareData.settings) {
          const settings = shareData.settings;
          this.backgroundColor = settings.backgroundColor || this.backgroundColor;
          this.groundColor = settings.groundColor || this.groundColor;
          this.groundPositionY = settings.groundPositionY !== undefined ? settings.groundPositionY : this.groundPositionY;
          this.showGround = settings.showGround !== undefined ? settings.showGround : this.showGround;
          this.useGroundTexture = settings.useGroundTexture !== undefined ? settings.useGroundTexture : this.useGroundTexture;
          this.useCheckerboard = settings.useCheckerboard !== undefined ? settings.useCheckerboard : this.useCheckerboard;
                  // Marker settings removed
        }
  
        // Apply shared colors
        if (shareData.colors) {
          shareData.colors.forEach((colorHex, index) => {
            if (index < this.colors.length) {
              this.colors[index].setHex(colorHex);
            }
          });
        }
  
        if (shareData.alphaValues) {
          this.alphaValues = [...shareData.alphaValues];
        }
  
        // Set current frame
        if (shareData.currentFrame !== undefined) {
          this.frame = Math.round(shareData.currentFrame);
          this.updateDisplayedTime(this.frame);
        }
  
        // Initialize the 3D scene
        await this.$nextTick();
        if (!this.sceneInitializing) {
          this.sceneInitializing = true;
        }
        this.initScene();
  
        // After scene is initialized, create markers and forces if they exist
        if (this.markersDatasets && Object.keys(this.markersDatasets).length > 0) {
          this.createMarkerSpheres();
        }
        if (this.forcesDatasets && Object.keys(this.forcesDatasets).length > 0) {
          this.createForceArrows();
        }
  
        // Start the animation loop for shared visualizations
        this.animate();
  
        // Load 3D models
        let totalModelsToLoad = 0;
        let modelsLoaded = 0;
  
        // Count total models to load
        this.animations.forEach((animation, index) => {
          for (let body in animation.data.bodies) {
            let bd = animation.data.bodies[body];
            totalModelsToLoad += bd.attachedGeometries.length;
          }
        });
  
        console.log(`Total models to load: ${totalModelsToLoad}`);
  
        const checkAllModelsLoaded = () => {
          modelsLoaded++;
          if (modelsLoaded >= totalModelsToLoad) {
            console.log(`[loadSharedVisualization] All models loaded. Ready for animation.`);
            console.log(`[loadSharedVisualization] Current state - Frame: ${this.frame}, Playing: ${this.playing}, Frames length: ${this.frames.length}`);
  
            // Update time to match the current frame now that data is fully loaded
            if (shareData.currentFrame !== undefined) {
              this.updateDisplayedTime(this.frame);
            }
  
            // All models loaded, now animate to current frame
            setTimeout(() => {
              this.animateOneFrame();
              console.log(`[loadSharedVisualization] Initial frame animation complete. Try using play controls or navigating frames.`);
              
              // Restore timelapse meshes if they exist in shared data
              if (shareData.timelapse && shareData.timelapse.enabled && shareData.timelapse.meshes) {
                this.restoreTimelapseFromShare(shareData.timelapse);
              }
            }, 100);
          }
        };
  
        // If no models to load, animate immediately
        if (totalModelsToLoad === 0) {
          // Update time to match the current frame
          if (shareData.currentFrame !== undefined) {
            this.updateDisplayedTime(this.frame);
          }
  
          setTimeout(() => {
            this.animateOneFrame();
            
            // Restore timelapse meshes if they exist in shared data
            if (shareData.timelapse && shareData.timelapse.enabled && shareData.timelapse.meshes) {
              this.restoreTimelapseFromShare(shareData.timelapse);
            }
          }, 100);
        }
  
        this.animations.forEach((animation, index) => {
          for (let body in animation.data.bodies) {
            let bd = animation.data.bodies[body];
            bd.attachedGeometries.forEach((geom) => {
              this.loadGeometryWithFallback(geom, animation.modelFolderName, (root) => {
                root.castShadow = false;
                root.receiveShadow = false;
  
                root.traverse((child) => {
                  if (child instanceof THREE.Mesh) {
                    child.castShadow = false;
                    child.material = new THREE.MeshPhongMaterial({
                      color: this.colors[index],
                      transparent: this.alphaValues[index] < 1.0,
                      opacity: this.alphaValues[index] || 1.0
                    });
                  }
                });
  
                const meshKey = `anim${index}_${body}${geom}`;
                this.meshes[meshKey] = root;
                this.meshes[meshKey].scale.set(bd.scaleFactors[0], bd.scaleFactors[1], bd.scaleFactors[2]);
  
                root.position.add(animation.offset);
                this.scene.add(root);
  
                // Check if all models are loaded
                checkAllModelsLoaded();
              }, (error) => {
                console.error('Error loading geometry with fallback:', error);
                checkAllModelsLoaded();
              });
            });
          }
        });
  
        // Apply camera position if shared
        if (shareData.camera && this.camera && this.controls) {
          setTimeout(() => {
            if (Array.isArray(shareData.camera)) {
              // New format: [posX, posY, posZ, targetX, targetY, targetZ]
              this.camera.position.set(
                shareData.camera[0],
                shareData.camera[1],
                shareData.camera[2]
              );
  
              this.controls.target.set(
                shareData.camera[3],
                shareData.camera[4],
                shareData.camera[5]
              );
            } else {
              // Old format: {position: {x, y, z}, target: {x, y, z}}
              this.camera.position.set(
                shareData.camera.position.x,
                shareData.camera.position.y,
                shareData.camera.position.z
              );
  
              this.controls.target.set(
                shareData.camera.target.x,
                shareData.camera.target.y,
                shareData.camera.target.z
              );
            }
  
            this.controls.update();
          }, 1000);
        }
  
        console.log('Shared visualization loaded successfully');
        this.loadingSharedSession = false;
  
      } catch (error) {
        console.error('Error loading shared visualization:', error);
        this.$toasted.error('Failed to load shared visualization');
        this.loadingSharedSession = false;
      }
    },
  
    copyToClipboard(text) {
      if (navigator.clipboard) {
        navigator.clipboard.writeText(text).then(() => {
          this.showToast('success', 'Share URL copied to clipboard!');
        }).catch(() => {
          this.fallbackCopyToClipboard(text);
        });
      } else {
        this.fallbackCopyToClipboard(text);
      }
    },
  
    fallbackCopyToClipboard(text) {
      const textArea = document.createElement('textarea');
      textArea.value = text;
      document.body.appendChild(textArea);
      textArea.focus();
      textArea.select();
      try {
        document.execCommand('copy');
        this.showToast('success', 'Share URL copied to clipboard!');
      } catch (err) {
        console.error('Fallback: Oops, unable to copy', err);
        this.showToast('error', 'Failed to copy URL to clipboard');
      }
      document.body.removeChild(textArea);
    },
  
    openInNewTab(url) {
      window.open(url, '_blank');
    },
  
    cleanupOldShares() {
      // Clean up old share data from localStorage
      const keysToRemove = [];
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key && key.startsWith('opencap_share_')) {
          keysToRemove.push(key);
        }
      }
  
      keysToRemove.forEach(key => {
        localStorage.removeItem(key);
      });
  
      console.log(`Cleaned up ${keysToRemove.length} old share entries`);
      this.showToast('success', `Cleaned up ${keysToRemove.length} old share entries`);
    },
  
    downloadShareFile() {
      try {
        const shareData = this.getShareData();
        const jsonString = JSON.stringify(shareData, null, 2);
  
        // Create blob and download
        const blob = new Blob([jsonString], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
  
        const link = document.createElement('a');
        link.href = url;
        link.download = `${this.shareFileName}.json`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
  
        // Clean up the URL
        URL.revokeObjectURL(url);

        this.showToast('success', 'Share file downloaded successfully!');
      } catch (error) {
        console.error('Error downloading share file:', error);
        this.showToast('error', 'Failed to download share file');
      }
    },
    downloadConvertedJson(animationIndex) {
      try {
        const animation = this.animations[animationIndex];
        if (!animation) {
          this.$toasted.error('Animation not found');
          return;
        }
  
        // Get the converted JSON data from the map using the filename
        const convertedJsonData = this.convertedJsonDataMap[animation.fileName];
        if (!convertedJsonData) {
          this.$toasted.error('Converted JSON data not found for this animation');
          return;
        }
  
        // Create JSON string
        const jsonString = JSON.stringify(convertedJsonData, null, 2);
  
        // Create blob and download
        const blob = new Blob([jsonString], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
  
        const link = document.createElement('a');
        link.href = url;
        link.download = animation.fileName;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
  
        // Clean up the URL
        URL.revokeObjectURL(url);

        this.showToast('success', 'Converted JSON file downloaded successfully!');
      } catch (error) {
        console.error('Error downloading converted JSON file:', error);
        this.$toasted.error('Failed to download converted JSON file');
      }
    },
  },
}
