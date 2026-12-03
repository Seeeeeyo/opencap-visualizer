import * as THREE from 'three'
import { apiError } from '@/util/ErrorMessage.js'
import { objLoader } from '@/util/threeLoaders.js'

export default {
  methods: {
    async handleFileUpload(event, options = {}) {
        const files = event.target.files;
        if (!files.length) return;
  
        try {
            this.geometryFallbackNotified = false;
            this.customGeometryFallbackNotified = false;
            let selectedModel = this.selectedModelForImport;
            if (!options.skipModelSelection) {
                selectedModel = await this.requestModelSelection();
                if (!selectedModel) {
                    this.$toasted.info('Import canceled.');
                    return;
                }
            }
            const defaultModelChoice = this.modelChoices.find((choice) =>
                choice.enabled && choice.folder_name !== this.customGeometryModelKey
            );
            const fallbackModelFolder = defaultModelChoice?.folder_name || 'LaiArnold';
            const selectedModelFolder = selectedModel?.folder_name || this.selectedModelFolder || fallbackModelFolder;

            if (!this.scene && !this.sceneInitializing) {
                this.sceneInitializing = true;
                await this.$nextTick();
                this.initScene();
            }
  
            const filePromises = Array.from(files).map(file => {
                return new Promise((resolve, reject) => {
                    const reader = new FileReader();
                    reader.onload = (e) => {
                        try {
                            const data = JSON.parse(e.target.result);
                            resolve({ data, file });
                        } catch (error) {
                            reject({ error, file });
                        }
                    };
                    reader.readAsText(file);
                });
            });
  
            const results = await Promise.allSettled(filePromises);
  
            const successfulResults = results
                .filter(result => result.status === 'fulfilled')
                .map(result => result.value);
  
            const errors = results.filter(result => result.status === 'rejected');
            errors.forEach(error => {
                console.error('Error loading file:', error.reason);
                this.$toasted.error(`Error loading file: ${error.reason.file.name}`);
            });
  
            if (successfulResults.length === 0) {
                this.$toasted.error('No valid files could be loaded');
                return;
            }
  
            const shareFiles = successfulResults.filter(({ data }) =>
                (data && data.animations && Array.isArray(data.animations)) ||
                (data && data.smplSequences && Array.isArray(data.smplSequences))
            );
  
            if (shareFiles.length > 0) {
                const shareData = shareFiles[0].data;
                this.loadSharedVisualization(shareData);
                this.$toasted.success('Share file loaded successfully!');
                return;
            }
  
            const animationPayloads = [];
            const smplPayloads = [];
  
            successfulResults.forEach(({ data, file }) => {
                const offset = new THREE.Vector3(0, 0, 0);
                const fileFps = this.calculateFrameRate(data.time);
  
                if (data && data.vertices && data.frame_count) {
                    smplPayloads.push({ data, file });
                    return;
                }
  
                const newAnimIndex = this.animations.length;
                this.animations.push({
                    data: data,
                    offset: offset,
                    rotation: new THREE.Euler(0, 0, 0, 'XYZ'),
                    fileName: file.name,
                    trialName: `Subject ${newAnimIndex + 1}`,
                    visible: true,
                    playable: true,
                    calculatedFps: fileFps,
                    speedMultiplier: 1.0,
                    modelFolderName: selectedModelFolder
                });
  
                if (this.animations.length === 1) {
                    this.frames = data.time;
                    this.trial = { results: [] };
                    this.frameRate = fileFps;
                    this.frame = 0;
                    if (Array.isArray(data.time) && data.time.length > 0) {
                        this.updateDisplayedTime(0);
                    } else {
                        this.time = "0.000";
                    }
                }
  
                this.initializeAlphaValue(newAnimIndex);
                this.extractMarkerDataFromJson(data, newAnimIndex, file.name);
  
                animationPayloads.push({ data, animIndex: newAnimIndex });
            });
  
            if (smplPayloads.length > 0) {
                const sceneReady = await this.ensureSceneReady();
                if (!sceneReady) {
                    this.$toasted.error('Unable to initialize viewer for SMPL data.');
                    return;
                }
  
                // First, load the example JSON file to initialize the scene correctly
                try {
                    console.log('Loading example mocap file to initialize scene...');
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
                    
                    console.log('Example file loaded and removed, scene initialized');
                } catch (error) {
                    console.error('Error loading example file:', error);
                }
  
                // Now load the actual SMPL files
                for (const { data, file } of smplPayloads) {
                    try {
                        await this.addSmplSequence(data, file.name);
                        this.$toasted.success(`SMPL file loaded: ${file.name}`);
                    } catch (error) {
                        console.error('Error adding SMPL sequence:', error);
                        this.$toasted.error(`Failed to load SMPL file: ${file.name}`);
                    }
                }
            }
  
            this.ensureColorArraysSync();
  
            let geometriesLoaded = 0;
            const totalGeometries = animationPayloads.reduce((total, { data }) => {
                return total + Object.values(data.bodies || {}).reduce((sum, body) =>
                    sum + body.attachedGeometries.length, 0);
            }, 0);
  
            let loadsFinalized = false;
            const finalizeLoads = () => {
                if (loadsFinalized) return;
                loadsFinalized = true;
  
                if (this.syncMode !== 'none') {
                    this.applySyncMode();
                } else if (this.animations.length > 1 && !this.liveMode) {
                    this.syncAllAnimations();
                }
  
                if (this.frames && this.frames.length > 0 && this.frameRate > 0) {
                    this.animationDurationInSeconds = (this.frames.length - 1) / this.frameRate;
                }
  
                this.animate();
                this.frame = 0;
                this.animateOneFrame();
                if (!this.playing) {
                    this.togglePlay(true);
                }
                window.allVisualsLoaded = true;
            };
  
            if (animationPayloads.length > 0) {
                const sceneReady = await this.ensureSceneReady();
                if (!sceneReady) {
                    this.$toasted.error('Unable to initialize viewer for animation data.');
                    return;
                }
  
                animationPayloads.forEach(({ data, animIndex }) => {
                    for (let body in data.bodies) {
                        let bd = data.bodies[body];
                        bd.attachedGeometries.forEach((geom) => {
                            this.loadGeometryWithFallback(geom, this.animations[animIndex]?.modelFolderName, (root) => {
                                if (!this.scene) return;
  
                                root.castShadow = false;
                                root.receiveShadow = false;
  
                                root.traverse((child) => {
                                    if (child instanceof THREE.Mesh) {
                                        child.castShadow = false;
                                        child.material = new THREE.MeshPhongMaterial({
                                            color: this.colors[animIndex % this.colors.length],
                                            transparent: false,
                                            opacity: 1.0
                                        });
                                    }
                                });
  
                                const meshKey = `anim${animIndex}_${body}${geom}`;
                                this.meshes[meshKey] = root;
                                this.meshes[meshKey].scale.set(
                                    bd.scaleFactors[0],
                                    bd.scaleFactors[1],
                                    bd.scaleFactors[2]
                                );
                                const animation = this.animations[animIndex];
                                if (animation && animation.offset) {
                                    root.position.add(animation.offset);
                                }
                                this.scene.add(root);
  
                                geometriesLoaded++;
                                if (geometriesLoaded === totalGeometries) {
                                    finalizeLoads();
                                }
                            }, (error) => {
                                console.error('Error loading geometry with fallback:', error);
                                geometriesLoaded++;
                                if (geometriesLoaded === totalGeometries) {
                                    finalizeLoads();
                                }
                            });
                        });
                    }
                });
            }
  
            if (totalGeometries === 0) {
                finalizeLoads();
            }
        } finally {
            event.target.value = '';
        }
    },
    async handleDrop(event) {
      event.preventDefault();
  
      const files = Array.from(event.dataTransfer.files);
      console.log('Files dropped:', files.map(f => f.name));
  
      // Reset temporary file state variables to ensure clean state
      this.forcesFile = null;
      this.markersFile = null;
  
      // Detect skeleton files (PKL files that are skeleton-only, NOT JSON files)
      // JSON files should be loaded as regular OpenCap JSON format
      const skeletonFiles = files.filter(file => {
        const name = file.name.toLowerCase();
        // Only PKL/pickle files are skeleton sequences, JSON files go to regular OpenCap loader
        return (name.endsWith('.pkl') || name.endsWith('.pickle')) && 
               (name.includes('skeleton') || name.includes('_pp') || name.includes('rotated'));
      });
      
      // Separate files by type - all JSON files go to regular OpenCap JSON processing
      const jsonFiles = files.filter(file => file.name.toLowerCase().endsWith('.json'));
      const trcFiles = files.filter(file => file.name.toLowerCase().endsWith('.trc'));
      const osimFiles = files.filter(file => file.name.toLowerCase().endsWith('.osim'));
      const motFiles = files.filter(file => file.name.toLowerCase().endsWith('.mot'));
      const smplFiles = files.filter(file => {
        const name = file.name.toLowerCase();
        // Exclude skeleton files, intrinsics files, and camera files
        return (name.endsWith('.pkl') || name.endsWith('.pickle')) && 
               !name.includes('intrinsic') && 
               !name.includes('extrinsic') &&
               !name.includes('camera') &&
               !name.includes('skeleton') &&
               !name.includes('_pp') &&
               !name.includes('rotated');
      });
      const intrinsicsFiles = files.filter(file => {
        const name = file.name.toLowerCase();
        // Match files with intrinsic/extrinsic/camera in name, or intrinsics-only files
        return (name.endsWith('.pkl') || name.endsWith('.pickle')) && 
               (name.includes('intrinsic') || name.includes('extrinsic') || name.includes('camera'));
      });
      const videoFiles = files.filter(file => file.type === 'video/mp4' || file.type === 'video/webm');
  
      // Categorize .mot files as either motion or force files
      const { motionFiles, forceFiles } = await this.categorizeMotFiles(motFiles);
  
      console.log('Categorized files:', {
        json: jsonFiles.length,
        trc: trcFiles.length,
        osim: osimFiles.length,
        motion: motionFiles.length,
        force: forceFiles.length,
        smpl: smplFiles.length,
        skeleton: skeletonFiles.length,
        intrinsics: intrinsicsFiles.length,
        video: videoFiles.length
      });
  
      // Handle video files
      if (videoFiles.length > 0) {
        this.videoFile = videoFiles[0];
        this.videoUrl = URL.createObjectURL(this.videoFile);
        this.$toasted.success(`Video loaded: ${videoFiles[0].name}`);
      }
  
      // Handle JSON files
      if (jsonFiles.length > 0) {
        const dataTransfer = new DataTransfer();
        jsonFiles.forEach(file => dataTransfer.items.add(file));
  
        const fakeEvent = {
          target: {
            files: dataTransfer.files,
            value: ''
          }
        };
  
        this.handleFileUpload(fakeEvent);
      }
  
      // Handle TRC files as marker files
      if (trcFiles.length > 0) {
        for (const trcFile of trcFiles) {
          // Wait to ensure animations are fully loaded if JSON files were also dropped
          await new Promise(resolve => setTimeout(resolve, 300));
  
          // Load as marker file using the existing marker loading infrastructure
          this.markersFile = trcFile;
  
          // Handle standalone marker files and associated marker files differently
          if (this.animations.length === 0) {
            // Load as standalone markers without creating an animation
            this.selectedAnimationForMarkers = null;
          } else {
            // Auto-associate with first animation that doesn't have markers, starting from newest
            let targetAnimationIndex = this.animations.length - 1; // Start with newest animation
            let foundAvailable = false;
  
            // Check from newest to oldest
            for (let i = this.animations.length - 1; i >= 0; i--) {
              if (!this.markersDatasets[i]) {
                targetAnimationIndex = i;
                foundAvailable = true;
                break;
              }
            }
  
            // If all animations have markers, use the most recent one and replace
            if (!foundAvailable) {
              targetAnimationIndex = this.animations.length - 1;
              const animationName = this.animations[targetAnimationIndex].trialName || `Animation ${targetAnimationIndex + 1}`;
              this.$toasted.info(`Replacing existing markers for ${animationName}`);
            }
  
            this.selectedAnimationForMarkers = targetAnimationIndex;
          }
  
          // Load the marker file
          await this.loadMarkersFile();
  
          this.$toasted.success(`Marker file loaded: ${trcFile.name}`);
        }
      }
  
      // Handle OpenSim files (.osim + motion .mot)
      if (osimFiles.length > 0 && motionFiles.length > 0) {
        // Process each pair of osim and mot files
        const minPairs = Math.min(osimFiles.length, motionFiles.length);
        for (let i = 0; i < minPairs; i++) {
          this.osimFile = osimFiles[i];
          this.motFile = motionFiles[i];
          await this.convertAndLoadOpenSimFiles();
        }
  
        // Warn about unpaired files
        if (osimFiles.length > motionFiles.length) {
          this.$toasted.warning(`${osimFiles.length - motionFiles.length} .osim files have no matching .mot files`);
        } else if (motionFiles.length > osimFiles.length) {
          this.$toasted.warning(`${motionFiles.length - osimFiles.length} .mot files have no matching .osim files`);
        }
      } else if (osimFiles.length > 0 || motionFiles.length > 0) {
        // Store individual files if we don't have pairs
        if (osimFiles.length > 0) {
          this.osimFile = osimFiles[0];
        }
        if (motionFiles.length > 0) {
          this.motFile = motionFiles[0];
        }
  
        if (osimFiles.length > 0 && motionFiles.length === 0) {
          this.$toasted.info('OSIM file loaded. Drop a .mot file to complete the pair.');
        } else if (osimFiles.length === 0 && motionFiles.length > 0) {
          this.$toasted.info('Motion file loaded. Drop an .osim file to complete the pair.');
        }
      }
  
      // Handle force files (after animations are loaded)
      if (forceFiles.length > 0) {
        console.log('Processing force files:', forceFiles.map(f => f.name));
        // Wait to ensure animations are fully loaded
        await new Promise(resolve => setTimeout(resolve, 300));
  
        for (const forceFile of forceFiles) {
          await this.processForceFile(forceFile);
        }
      }
  
      // Handle SMPL files (PKL files)
      if (smplFiles.length > 0) {
        console.log('Processing SMPL files:', smplFiles.map(f => f.name));
        if (intrinsicsFiles.length > 0) {
          console.log('Found intrinsics files:', intrinsicsFiles.map(f => f.name));
        }
        // Wait to ensure scene is initialized if needed
        if (!this.scene && !this.sceneInitializing) {
          this.sceneInitializing = true;
          await this.$nextTick();
          this.initScene();
        }
        
        // Use first intrinsics file for all SMPL files (or match by name if needed)
        const intrinsicsFile = intrinsicsFiles.length > 0 ? intrinsicsFiles[0] : null;
        
        for (const smplFile of smplFiles) {
          await this.processSmplSequenceFile(smplFile, intrinsicsFile);
        }
      }

      // Handle skeleton files (PKL files with joints only)
      if (skeletonFiles.length > 0) {
        console.log('Processing skeleton files:', skeletonFiles.map(f => f.name));
        if (intrinsicsFiles.length > 0) {
          console.log('Found intrinsics files for skeleton:', intrinsicsFiles.map(f => f.name));
        }
        // Wait to ensure scene is initialized if needed
        if (!this.scene && !this.sceneInitializing) {
          this.sceneInitializing = true;
          await this.$nextTick();
          this.initScene();
        }
        
        // Use first intrinsics file for all skeleton files
        const intrinsicsFile = intrinsicsFiles.length > 0 ? intrinsicsFiles[0] : null;
        
        for (const skeletonFile of skeletonFiles) {
          await this.processSkeletonSequenceFile(skeletonFile, intrinsicsFile);
        }
      }

      // Handle intrinsics/extrinsics files directly (for video plane positioning with OpenCap JSON)
      if (intrinsicsFiles.length > 0 && (jsonFiles.length > 0 || this.animations.length > 0)) {
        // Process intrinsics files to extract camera parameters for video plane
        for (const intrinsicsFile of intrinsicsFiles) {
          await this.processIntrinsicsFile(intrinsicsFile);
        }
      }
  
      // Show completion message
      if (files.length > 0) {
        this.$toasted.success(`Processed ${files.length} files successfully`);
      }
  
      // Initialize scene if needed
      if (!this.scene &&
          !this.sceneInitializing &&
          (jsonFiles.length > 0 || trcFiles.length > 0 || (osimFiles.length > 0 && motionFiles.length > 0))) {
        this.sceneInitializing = true;
        // Wait for Vue to update the DOM with the sceneInitializing flag
        this.$nextTick(() => {
          this.$nextTick(() => {
            this.initScene();
          });
        });
      }
    },
    loadSampleFiles(sampleSet = 'STS', subjectsFilter = null, loadVideo = false) { // Default to 'STS' if no set is provided
        console.log(`loadSampleFiles called for set: ${sampleSet}, subjects filter: ${subjectsFilter}, loadVideo: ${loadVideo}`);
  
        // Validate sample set name, default to 'STS' if invalid
        const validSets = ['squat', 'walk', 'STS', 'rmasb', 'walk_ts'];
        if (!validSets.includes(sampleSet)) {
            console.warn(`Invalid sample set "${sampleSet}" provided. Defaulting to 'STS'.`);
            sampleSet = 'STS';
        }
  
        // Define available subjects and their corresponding sample files
        const availableSubjects = {
            'mocap': `/samples/${sampleSet}/sample_mocap.json`,
            'mono': `/samples/${sampleSet}/sample_mono.json`,
            'wham': `/samples/${sampleSet}/sample_wham.json`
        };

        // Filter subjects based on URL parameter if provided
        let sampleFiles;
        if (subjectsFilter && subjectsFilter.length > 0) {
            // Parse comma-separated subjects and filter to valid ones
            const requestedSubjects = subjectsFilter
                .split(',')
                .map(s => s.trim().toLowerCase())
                .filter(s => Object.prototype.hasOwnProperty.call(availableSubjects, s));
            
            if (requestedSubjects.length > 0) {
                sampleFiles = requestedSubjects.map(s => availableSubjects[s]);
                console.log(`Filtered to subjects: ${requestedSubjects.join(', ')}`);
            } else {
                console.warn(`No valid subjects in filter "${subjectsFilter}". Loading all subjects.`);
                sampleFiles = Object.values(availableSubjects);
            }
        } else {
            // No filter, load all subjects
            sampleFiles = Object.values(availableSubjects);
        }
  
        // Add GRF.mot for walk sample set
        if (sampleSet === 'walk') {
            sampleFiles.push(`/samples/${sampleSet}/GRF.mot`);
        }
  
        console.log('Attempting to fetch potential sample files:', sampleFiles);
  
        // Show loading indicator
        this.trialLoading = true;
  
        // Clear existing animations before loading new ones
        this.animations = [];
        this.clearExistingObjects(); // Clear meshes and sprites from previous loads
  
        // First, try to fetch param.json for offsets
        const paramUrl = `/samples/${sampleSet}/param.json`;
        const paramPromise = fetch(paramUrl)
            .then(response => {
                if (!response.ok) {
                    console.log(`No param.json found for ${sampleSet}, using default offsets`);
                    return null;
                }
                return response.json();
            })
            .catch(error => {
                console.log(`Error fetching param.json for ${sampleSet}:`, error);
                return null;
            });

        // Fetch all potential sample files, handling individual failures
        Promise.all([paramPromise, ...sampleFiles.map(url => {
          const isMotOrTrc = url.endsWith('.mot') || url.endsWith('.trc');
          return fetch(url)
              .then(response => {
                  if (!response.ok) {
                      // Log warning but don't throw error, return null to indicate failure
                      console.warn(`Sample file not found or failed to load: ${url} (${response.status})`);
                      return null;
                  }
                  // If response is OK, parse based on file type
                  if (isMotOrTrc) {
                    return response.blob().then(blob => ({ blob, url }));
                  }
                  return response.json().then(data => ({ data, url }));
              })
              .catch(error => {
                  // Catch network or other fetch errors
                  console.warn(`Error fetching sample file ${url}:`, error);
                  return null; // Indicate failure
              })
        })]) // Close the map, then close the array, then close Promise.all
        .then(results => {
            // First result is paramData, rest are sample files
            const paramData = results[0];
            const sampleResults = results.slice(1);
            
            // Extract offsets from param.json if available
            let mocapOffsets = { x: 0, y: 0, z: 0 };
            if (paramData && paramData.mocap) {
                mocapOffsets = {
                    x: paramData.mocap.x_offset || 0,
                    y: paramData.mocap.y_offset || 0,
                    z: paramData.mocap.z_offset || 0
                };
                console.log('Loaded mocap offsets from param.json:', mocapOffsets);
            }
            
            // Filter out null results (failed fetches)
            const successfulResults = sampleResults.filter(r => r !== null);
  
            console.log(`Successfully loaded ${successfulResults.length} sample files.`);
  
            // If no files were loaded successfully, show an error or message
            if (successfulResults.length === 0) {
                console.error('No valid sample files found for set:', sampleSet);
                alert(`Could not load any sample files for the set: ${sampleSet}. Please check the /public/samples/${sampleSet} folder.`);
                this.trialLoading = false;
                return; // Stop processing
            }
  
            // Load video if requested
            if (loadVideo) {
                const videoUrl = `/samples/${sampleSet}/video.mp4`;
                fetch(videoUrl)
                    .then(response => {
                        if (!response.ok) {
                            console.warn(`Video file not found: ${videoUrl}`);
                            return null;
                        }
                        return response.blob();
                    })
                    .then(blob => {
                        if (blob) {
                            // Clean up previous video URL if it exists
                            if (this.videoUrl) {
                                URL.revokeObjectURL(this.videoUrl);
                            }
                            // Create File object from blob
                            const videoFile = new File([blob], `video.mp4`, { type: 'video/mp4' });
                            this.videoFile = videoFile;
                            this.videoUrl = URL.createObjectURL(videoFile);
                            this.videoMinimized = false; // Ensure video starts in full size
                            
                            // Reset video plane settings to defaults (show video plane = false)
                            this.videoPlaneSettings.visible = false;
                            this.videoPlaneSettings.followCamera = true;
                            
                            console.log('Sample video loaded:', videoUrl);
                            
                            // Force a redraw
                            this.$nextTick(() => {
                                console.log('Video container should be visible now');
                                this.drawProjectedSkeleton();
                            });
                            
                            this.videoOverlayMode = true;
                            this.saveSettings();
                        }
                    })
                    .catch(error => {
                        console.warn(`Error loading sample video: ${error}`);
                    });
            }
  
            // Process the successfully loaded files
            successfulResults.forEach(async ({ data, blob, url }) => {
                // Get the filename from the URL
                const fileName = url.split('/').pop();
  
                if (blob) { // Handle .mot and .trc files
                  const file = new File([blob], fileName);
                  if (fileName.endsWith('.mot')) {
                    await this.processForceFile(file);
                  } else if (fileName.endsWith('.trc')) {
                    this.markersFile = file;
                    await this.loadMarkersFile();
                  }
                  return;
                }
  
                // Calculate FPS for this specific file
                const fileFps = this.calculateFrameRate(data.time);
  
                // Determine offset based on file type (apply mocap offsets only to mocap files)
                const isMocapFile = fileName.includes('mocap');
                const fileOffset = isMocapFile 
                    ? new THREE.Vector3(mocapOffsets.x, mocapOffsets.y, mocapOffsets.z)
                    : new THREE.Vector3(0, 0, 0);
                
                if (isMocapFile && (mocapOffsets.x !== 0 || mocapOffsets.y !== 0 || mocapOffsets.z !== 0)) {
                    console.log(`Applying offsets to ${fileName}:`, fileOffset);
                }
  
                // Create animation data with better names
                this.animations.push({
                    data: data,
                    offset: fileOffset,
                    rotation: new THREE.Euler(0, 0, 0, 'XYZ'),
                    fileName: fileName,
                    trialName: fileName.replace('sample_', '').replace('.json', ''),
                    visible: true,  // Ensure visibility is true by default
                    playable: true, // Add playable property, default to true
                    calculatedFps: fileFps // Store calculated FPS
                });
  
                // Extract marker data from sample JSON file for plotting
                this.extractMarkerDataFromJson(data, this.animations.length - 1, fileName);
  
                // Set up the trial and frames from the *first successfully loaded* animation
                if (this.animations.length === 1) {
                    this.frames = data.time;
                    this.trial = { results: [] };
                    // Set the global frameRate based on the first sample file loaded
                    this.frameRate = this.animations[0].calculatedFps;
                    console.log(`Using timeline and frame rate from: ${fileName}`);
                }
            });
  
            // Force Vue to update the DOM before proceeding
            this.$nextTick(() => {
                // Initialize the scene if needed
                if (!this.scene || !this.renderer) {
                    console.log('Initializing scene for sample files...');
                    // Clear the container first (should be handled by clearExistingObjects if needed)
                    const container = this.$refs.mocap;
                    if (container) {
                        while (container.firstChild) {
                            container.removeChild(container.firstChild);
                        }
                    }
  
                    // Initialize the scene
                    this.initScene();
  
                    // Wait a bit for the scene to be fully initialized
                    setTimeout(() => {
                        this.loadGeometriesForSamples();
                    }, 100);
                } else {
                    // Scene already exists, just load geometries
                    console.log('Scene already exists, loading geometries for new samples...');
                    this.loadGeometriesForSamples();
                }
            });
        })
        .catch(error => {
            // This catch is for potential errors in the processing logic after Promise.all
            console.error('Error processing sample files:', error);
            this.trialLoading = false;
            alert('An unexpected error occurred while processing sample files.');
        });
    },
    clearExistingObjects() {
        // Clear any existing meshes
        Object.keys(this.meshes).forEach(key => {
            const mesh = this.meshes[key];
            if (mesh) {
                this.scene.remove(mesh);
                mesh.traverse((child) => {
                    if (child instanceof THREE.Mesh) {
                        if (child.geometry) child.geometry.dispose();
                        if (child.material) {
                            if (Array.isArray(child.material)) {
                                child.material.forEach(material => material.dispose());
                            } else {
                                child.material.dispose();
                            }
                        }
                    }
                });
            }
        });
        this.meshes = {};
  
        // Clear any existing text sprites
        Object.keys(this.textSprites).forEach(key => {
            const sprite = this.textSprites[key];
            if (sprite) {
                this.scene.remove(sprite);
                if (sprite.material.map) sprite.material.map.dispose();
                sprite.material.dispose();
            }
        });
        this.textSprites = {};
    },
    loadGeometriesForSamples() {
        // Load geometries
        let geometriesLoaded = 0;
        const totalGeometries = this.animations.reduce((total, animation) => {
            return total + Object.values(animation.data.bodies).reduce((sum, body) =>
                sum + body.attachedGeometries.length, 0);
        }, 0);
  
        if (totalGeometries === 0) {
            console.error('No geometries found in sample files');
            this.finishSampleLoading();
                return;
            }
  
        this.animations.forEach((animation, index) => {
            // Initialize the alpha value for each sample animation
            this.initializeAlphaValue(index);
        });
  
        // Ensure all color arrays are synchronized after initializing alpha values
        this.ensureColorArraysSync();
  
        this.animations.forEach((animation, index) => {
            for (let body in animation.data.bodies) {
                let bd = animation.data.bodies[body];
                bd.attachedGeometries.forEach((geom) => {
                    this.loadGeometryWithFallback(geom, animation.modelFolderName, (root) => {
                        if (!this.scene) return;
  
                        root.castShadow = true;
                        root.receiveShadow = true;
  
                        root.traverse((child) => {
                            if (child instanceof THREE.Mesh) {
                                child.castShadow = true;
                                child.material = new THREE.MeshPhongMaterial({
                                    color: this.colors[index % this.colors.length],
                                    transparent: false, // Default to opaque
                                    opacity: 1.0 // Default to fully opaque
                                });
                            }
                        });
  
                        const meshKey = `anim${index}_${body}${geom}`;
                        this.meshes[meshKey] = root;
                        this.meshes[meshKey].scale.set(
                            bd.scaleFactors[0],
                            bd.scaleFactors[1],
                            bd.scaleFactors[2]
                        );
                        root.position.add(animation.offset);
                        this.scene.add(root);
  
                        // Track loaded geometries
                        geometriesLoaded++;
  
                        // If all geometries are loaded
                        if (geometriesLoaded === totalGeometries) {
                            this.finishSampleLoading();
                        }
                    }, (error) => {
                        console.error('Error loading geometry with fallback:', error);
                        geometriesLoaded++;
                        if (geometriesLoaded === totalGeometries) {
                            this.finishSampleLoading();
                        }
                    });
                });
            }
        });
    },
    finishSampleLoading() {
        // After loading everything, sync the animations if we have more than one
        if (this.animations.length > 1) {
            this.syncAllAnimations();
        }
  
        // Initialize timing
        this.frame = 0;
        // Use the actual time from the frames array if available
        if (this.frames[0] !== undefined) {
            this.updateDisplayedTime(0);
        } else {
            this.time = "0.000";
        }
  
        // Start animation loop and render first frame
        this.animate();
        this.animateOneFrame();
  
        // Hide loading indicator
        this.trialLoading = false;
  
        // Start playing automatically after a short delay to ensure everything is ready
        setTimeout(() => {
            this.togglePlay(true);
        }, 100);
    },
    selectOsimFile(event) {
        const file = event.target.files[0];
        if (file && file.name.endsWith('.osim')) {
            this.osimFile = file;
            // If we already have a .mot file, auto-convert
            if (this.motFile) {
                this.convertAndLoadOpenSimFiles();
            }
        }
        // Clear the input so the same file can be selected again
        event.target.value = '';
    },
    selectMotFile(event) {
        const file = event.target.files[0];
        if (file && file.name.endsWith('.mot')) {
            this.motFile = file;
            // If we already have an .osim file, auto-convert
            if (this.osimFile) {
                this.convertAndLoadOpenSimFiles();
            }
        }
        // Clear the input so the same file can be selected again
        event.target.value = '';
    },
    async convertAndLoadOpenSimFiles() {
        if (!this.osimFile || !this.motFile) {
            alert('Please select both .osim and .mot files');
            return;
        }
  
        this.converting = true;
        this.conversionError = null; // Reset any previous error
  
        try {
            console.log('Converting files using API:', this.apiUrl);
  
            // Create a FormData object to send the files
            const formData = new FormData();
            formData.append('osim_file', this.osimFile);
            formData.append('mot_file', this.motFile);
  
            // Call the API to convert the files
            const response = await fetch(this.apiUrl, {
                method: 'POST',
                body: formData,
            });
  
            // Check if response is not ok before trying to parse JSON
            if (!response.ok) {
                let errorText = '';
                try {
                    // Try to get detailed error from response body
                    const errorData = await response.json();
                    errorText = errorData.error || errorData.message || errorData.detail || JSON.stringify(errorData);
                } catch (e) {
                    // If can't parse JSON, use status text
                    errorText = await response.text() || `${response.status} ${response.statusText}`;
                }
  
                this.conversionError = errorText;
                apiError(errorText);
                // Clear the files on error
                this.osimFile = null;
                this.motFile = null;
                throw new Error(errorText);
            }
  
            // Parse the JSON response (only if response was ok)
            const data = await response.json();
  
            // Check if the API returned an error in a successful response
            if (data.error) {
                this.conversionError = data.error;
                apiError(data.error);
                // Clear the files on error
                this.osimFile = null;
                this.motFile = null;
                throw new Error(data.error);
            }
  
            // Create a "virtual" File object with the JSON data
            const jsonBlob = new Blob([JSON.stringify(data)], { type: 'application/json' });
            const jsonFileName = `${this.osimFile.name.replace('.osim', '')}.json`;
            const jsonFile = new File([jsonBlob], jsonFileName, { type: 'application/json' });
            
            // Store the converted JSON data for later download
            this.$set(this.convertedJsonDataMap, jsonFileName, JSON.parse(JSON.stringify(data)));
            
            // Use our existing file handler with a fake event
            const dataTransfer = new DataTransfer();
            dataTransfer.items.add(jsonFile);
            
            const fakeEvent = {
                target: {
                    files: dataTransfer.files,
                    value: ''
                }
            };
            
            // At this point the OpenSim → JSON conversion is complete.
            // Hide the conversion overlay before prompting for model selection
            // so the dialog is fully visible and interactive.
            this.converting = false;
            
            // Process the converted JSON (this may show the model selection dialog)
            // console.log('Processing converted JSON file...');
            await this.handleFileUpload(fakeEvent);
            
            // Clear the selected files after successful conversion
            this.osimFile = null;
            this.motFile = null;
            
            // console.log('Conversion completed. Scene state:', {
            //   scene: !!this.scene,
            //   animations: this.animations.length,
            //   frames: this.frames ? this.frames.length : 0
            // });
            
            // Give more time for scene initialization and ensure it's properly set up
            await new Promise(resolve => setTimeout(resolve, 500));
            
            // Force scene initialization if it still doesn't exist
            if (!this.scene) {
              // console.log('Scene still not initialized after conversion, forcing initialization...');
              this.$nextTick(() => {
                this.initScene();
              });
              // Wait a bit more for the scene to initialize
              await new Promise(resolve => setTimeout(resolve, 300));
              
              // Check again and log the final state (commented out to reduce console spam)
              // console.log('Final scene state after forced initialization:', {
              //   scene: !!this.scene,
              //   renderer: !!this.renderer,
              //   camera: !!this.camera,
              //   animations: this.animations.length,
              //   frames: this.frames ? this.frames.length : 0
              // });
            }
  
        } catch (error) {
            console.error('Error converting OpenSim files:', error);
            // Only show alert if apiError wasn't already called
            if (!this.conversionError) {
                apiError(`Error converting files: ${error.message}`);
                this.conversionError = `Error converting files: ${error.message}`;
            }
            // Clear the files on any error
            this.osimFile = null;
            this.motFile = null;
        } finally {
            // Ensure the converting flag is cleared even if an unexpected error occurs
            // after the API call but before or during file handling.
            this.converting = false;
        }
    },
    handleOpenSimFiles(event) {
        const files = Array.from(event.target.files);
  
        // Filter for osim and mot files
        const osimFiles = files.filter(file => file.name.toLowerCase().endsWith('.osim'));
        const motFiles = files.filter(file => file.name.toLowerCase().endsWith('.mot'));
  
        // Only update the files that the user is explicitly selecting now
        // Don't clear existing selections unless we're replacing them
  
        // Handle .osim files
        if (osimFiles.length === 1) {
            this.osimFile = osimFiles[0];
        } else if (osimFiles.length > 1) {
            alert('Please select only one .osim file at a time');
            // Don't change existing selection if multiple files were selected
        }
  
        // Handle .mot files
        if (motFiles.length === 1) {
            this.motFile = motFiles[0];
        } else if (motFiles.length > 1) {
            alert('Please select only one .mot file at a time');
            // Don't change existing selection if multiple files were selected
        }
  
        // If we now have a complete pair, process them
        if (this.osimFile && this.motFile) {
            this.convertAndLoadOpenSimFiles();
        } else {
            // Otherwise provide guidance on what's still needed
            if (this.osimFile && !this.motFile) {
                alert('Please also select a .mot file');
            } else if (!this.osimFile && this.motFile) {
                alert('Please also select an .osim file');
            }
        }
  
        // Clear input value so same files can be selected again
        event.target.value = '';
    },
    loadJsonData(jsonData, modelFolderName = null, skipClear = false) {
        // Clear existing scene so we replace rather than append.
        // Pass skipClear=true when appending additional subjects (e.g. multi-subject live stream).
        if (!skipClear && this.scene) {
            this.clearScene();
        }

        const validModel = this.modelChoices.find((choice) =>
          choice.enabled && choice.folder_name === modelFolderName
        );
        if (validModel) {
          this.selectedModelForImport = validModel;
          this.selectedModelFolder = validModel.folder_name;
        } else if (!this.selectedModelForImport) {
          const defaultModel = this.modelChoices.find((choice) =>
            choice.enabled && choice.folder_name !== this.customGeometryModelKey
          );
          if (defaultModel) {
            this.selectedModelForImport = defaultModel;
            this.selectedModelFolder = defaultModel.folder_name;
          } else {
            this.selectedModelFolder = this.selectedModelFolder || 'LaiArnold';
          }
        }

        // Create a "virtual" File object with the JSON data
        const jsonBlob = new Blob([JSON.stringify(jsonData)], { type: 'application/json' });
        const jsonFile = new File([jsonBlob], 'data.json', { type: 'application/json' });

        // Use our existing file handler with a fake event
        const dataTransfer = new DataTransfer();
        dataTransfer.items.add(jsonFile);

        const fakeEvent = {
            target: {
                files: dataTransfer.files,
                value: ''
            }
        };

        // Process the JSON using our existing handler
        return this.handleFileUpload(fakeEvent, { skipModelSelection: true });
    },

    // --- Auto-connect: silently probe liveUrl and connect when a server appears ---

    openImportDialog() {
      this.showImportDialog = true;
    },
    requestModelSelection() {
      return new Promise((resolve) => {
        this.pendingModelSelectionResolve = resolve;
        this.selectedModelFolder = 'LaiArnold';
        this.showModelSelectionDialog = true;
      });
    },
    selectGeometryFolder() {
      if (this.$refs.geometryFolderInput) {
        this.$refs.geometryFolderInput.click();
      }
    },
    handleGeometryFolderSelect(event) {
      const files = Array.from(event.target.files || []);
      const objFiles = files.filter(file => file.name.toLowerCase().endsWith('.obj'));
      if (objFiles.length === 0) {
        this.customGeometryFilesByBaseName = {};
        this.customGeometryFolderName = '';
        this.customGeometryFileCount = 0;
        if (this.$toasted) this.$toasted.error('No .obj files found in selected folder.');
        return;
      }

      const map = {};
      objFiles.forEach((file) => {
        const baseName = file.name.replace(/\.[^/.]+$/, '').toLowerCase();
        if (!map[baseName]) map[baseName] = file;
      });

      this.customGeometryFilesByBaseName = map;
      this.customGeometryFileCount = Object.keys(map).length;
      this.customGeometryFolderName = files[0]?.webkitRelativePath?.split('/')[0] || 'Selected folder';
      this.customGeometryFallbackNotified = false;

      if (this.$toasted) {
        this.$toasted.success(`Loaded geometry folder with ${this.customGeometryFileCount} OBJ files.`);
      }
      event.target.value = '';
    },
    confirmModelSelection(model) {
      if (!model) return;
      if (model.folder_name === this.customGeometryModelKey && this.customGeometryFileCount === 0) {
        if (this.$toasted) this.$toasted.error('Upload a geometry folder before confirming this option.');
        return;
      }
      this.selectedModelForImport = model;
      this.showModelSelectionDialog = false;
      if (this.pendingModelSelectionResolve) {
        this.pendingModelSelectionResolve(model);
        this.pendingModelSelectionResolve = null;
      }
    },
    cancelModelSelection() {
      this.showModelSelectionDialog = false;
      if (this.pendingModelSelectionResolve) {
        this.pendingModelSelectionResolve(null);
        this.pendingModelSelectionResolve = null;
      }
    },
    buildGeometryPath(geom, folderName = '') {
      const baseName = geom.substr(0, geom.length - 4);
      const folderPart = (folderName && folderName !== this.customGeometryModelKey) ? `${folderName}/` : '';
      return `https://mc-opencap-public.s3.us-west-2.amazonaws.com/geometries/${folderPart}${baseName}.obj`;
    },
    buildGeometryPaths(geom, folderName = '') {
      if (folderName === this.customGeometryModelKey) {
        return [this.buildGeometryPath(geom, '')];
      }
      const sourceFolders = this.combinedModelGeometryFolders?.[folderName];
      if (sourceFolders?.length) {
        const baseName = geom.substr(0, geom.length - 4);
        const paths = [
          // Existing S3 model folders (Hu shoulder meshes first, then LaiArnold)
          ...sourceFolders.map((src) => this.buildGeometryPath(geom, src)),
          // Local merged copy under public/models/<combined>/
          `/models/${folderName}/${baseName}.obj`,
          // Generic S3 root fallback
          this.buildGeometryPath(geom, ''),
        ];
        return [...new Set(paths)];
      }
      const primary = this.buildGeometryPath(geom, folderName);
      const fallback = this.buildGeometryPath(geom, '');
      return primary === fallback ? [primary] : [primary, fallback];
    },
    getCustomGeometryFile(geom) {
      const baseName = geom.substr(0, geom.length - 4).toLowerCase();
      return this.customGeometryFilesByBaseName[baseName] || null;
    },
    loadCustomGeometryFile(file, onLoad, onError) {
      const reader = new FileReader();
      reader.onload = (event) => {
        try {
          const root = objLoader.parse(event.target.result);
          onLoad(root, `local:${file.name}`);
        } catch (error) {
          if (onError) onError(error);
        }
      };
      reader.onerror = () => {
        if (onError) onError(new Error(`Failed to read local geometry file: ${file.name}`));
      };
      reader.readAsText(file);
    },
    loadGeometryWithFallback(geom, folderName, onLoad, onError) {
      if (folderName === this.customGeometryModelKey) {
        const localFile = this.getCustomGeometryFile(geom);
        if (localFile) {
          this.loadCustomGeometryFile(localFile, onLoad, onError);
          return;
        }
        if (!this.customGeometryFallbackNotified) {
          this.customGeometryFallbackNotified = true;
          if (this.$toasted) {
            this.$toasted.info('Some uploaded geometries are missing. Falling back to generic S3 geometries.', { duration: 5000 });
          }
        }
      }

      const paths = this.buildGeometryPaths(geom, folderName);
      let i = 0;
      let lastError = null;
      const tryNext = () => {
        if (i >= paths.length) {
          if (onError) onError(lastError);
          return;
        }
        const path = paths[i++];
        objLoader.load(
          path,
          (root) => onLoad(root, path),
          undefined,
          (error) => {
            lastError = error;
            if (i < paths.length) {
              console.warn(`[geometry] Failed ${path}; trying fallback path.`);
              if (!this.geometryFallbackNotified && folderName) {
                this.geometryFallbackNotified = true;
                if (this.$toasted) {
                  this.$toasted.info(
                    `Some geometries are unavailable in "${folderName}". Loaded them from generic S3 instead.`,
                    { duration: 5000 }
                  );
                }
              }
            }
            tryNext();
          }
        );
      };
      tryNext();
    },
    selectFileType(inputRef) {
      this.$refs[inputRef].click();
      this.showImportDialog = false; // Close the dialog after selecting
    },
    setAllAnimationsPlayable(playable) {
      this.animations.forEach(animation => {
        animation.playable = playable;
      });
      this.smplSequences.forEach(sequence => {
        sequence.playable = playable;
      });
      this.markersPlayable = playable;
    },
  async openFileBrowser() {
    // If already converting files, don't allow another file selection
    if (this.converting) return;
  
    // Create a hidden file input if it doesn't exist
    const fileInput = document.createElement('input');
    fileInput.type = 'file';
    fileInput.multiple = true;
            fileInput.accept = '.json,.trc,.osim,.mot,video/mp4,video/webm';
  
    // Handle the file selection
    fileInput.onchange = async (event) => {
      const files = Array.from(event.target.files);
  
      if (files.length === 0) return;
  
      // Use the same logic as handleDrop for consistency
      const fakeDropEvent = {
        preventDefault: () => {},
        dataTransfer: { files: files }
      };
  
      await this.handleDrop(fakeDropEvent);
    };
  
    // Trigger file selection dialog
    fileInput.click();
  },
  },
}
