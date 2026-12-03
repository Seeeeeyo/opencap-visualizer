/**
 * Pure compression/decompression helpers for sharing animation scenes.
 */

export function compressAnimationData(animData) {
  const compressed = {
    t: animData.time,
    b: {},
  }

  Object.keys(animData.bodies).forEach((bodyKey) => {
    const body = animData.bodies[bodyKey]

    compressed.b[bodyKey] = {
      g: body.attachedGeometries,
      s: body.scaleFactors,
      p: [],
      r: [],
    }

    if (body.translation && body.translation.length > 0) {
      const positions = []
      for (let frame = 0; frame < body.translation.length; frame++) {
        if (frame === 0) {
          positions.push([
            Math.round(body.translation[frame][0] * 1000) / 1000,
            Math.round(body.translation[frame][1] * 1000) / 1000,
            Math.round(body.translation[frame][2] * 1000) / 1000,
          ])
        } else {
          const prev = body.translation[frame - 1]
          const curr = body.translation[frame]
          const deltaX = Math.round((curr[0] - prev[0]) * 1000) / 1000
          const deltaY = Math.round((curr[1] - prev[1]) * 1000) / 1000
          const deltaZ = Math.round((curr[2] - prev[2]) * 1000) / 1000

          if (Math.abs(deltaX) > 0.001 || Math.abs(deltaY) > 0.001 || Math.abs(deltaZ) > 0.001) {
            positions.push([deltaX, deltaY, deltaZ])
          } else {
            positions.push(null)
          }
        }
      }
      compressed.b[bodyKey].p = positions
    }

    if (body.rotation && body.rotation.length > 0) {
      const rotations = []
      for (let frame = 0; frame < body.rotation.length; frame++) {
        if (frame === 0) {
          rotations.push([
            Math.round(body.rotation[frame][0] * 1000) / 1000,
            Math.round(body.rotation[frame][1] * 1000) / 1000,
            Math.round(body.rotation[frame][2] * 1000) / 1000,
          ])
        } else {
          const prev = body.rotation[frame - 1]
          const curr = body.rotation[frame]
          const deltaX = Math.round((curr[0] - prev[0]) * 1000) / 1000
          const deltaY = Math.round((curr[1] - prev[1]) * 1000) / 1000
          const deltaZ = Math.round((curr[2] - prev[2]) * 1000) / 1000

          if (Math.abs(deltaX) > 0.001 || Math.abs(deltaY) > 0.001 || Math.abs(deltaZ) > 0.001) {
            rotations.push([deltaX, deltaY, deltaZ])
          } else {
            rotations.push(null)
          }
        }
      }
      compressed.b[bodyKey].r = rotations
    }
  })

  return compressed
}

export function decompressAnimationData(compressed) {
  const animData = {
    time: compressed.t,
    bodies: {},
  }

  Object.keys(compressed.b).forEach((bodyKey) => {
    const compressedBody = compressed.b[bodyKey]
    animData.bodies[bodyKey] = {
      attachedGeometries: compressedBody.g,
      scaleFactors: compressedBody.s,
      translation: [],
      rotation: [],
    }

    if (compressedBody.p && compressedBody.p.length > 0) {
      let currentPos = [0, 0, 0]
      for (let frame = 0; frame < compressedBody.p.length; frame++) {
        if (frame === 0) {
          currentPos = [...compressedBody.p[frame]]
        } else if (compressedBody.p[frame] !== null) {
          currentPos[0] += compressedBody.p[frame][0]
          currentPos[1] += compressedBody.p[frame][1]
          currentPos[2] += compressedBody.p[frame][2]
        }
        animData.bodies[bodyKey].translation.push([...currentPos])
      }
    }

    if (compressedBody.r && compressedBody.r.length > 0) {
      let currentRot = [0, 0, 0]
      for (let frame = 0; frame < compressedBody.r.length; frame++) {
        if (frame === 0) {
          currentRot = [...compressedBody.r[frame]]
        } else if (compressedBody.r[frame] !== null) {
          currentRot[0] += compressedBody.r[frame][0]
          currentRot[1] += compressedBody.r[frame][1]
          currentRot[2] += compressedBody.r[frame][2]
        }
        animData.bodies[bodyKey].rotation.push([...currentRot])
      }
    }
  })

  return animData
}

export function optimizeShareData(data) {
  const optimized = {
    v: 1,
    a: data.animations.map((anim) => ({
      d: anim.data,
      n: anim.trialName,
      f: anim.fileName,
      o: [anim.offset.x, anim.offset.y, anim.offset.z],
    })),
  }

  if (data.camera) {
    optimized.c = {
      p: [data.camera.position.x, data.camera.position.y, data.camera.position.z],
      t: [data.camera.target.x, data.camera.target.y, data.camera.target.z],
    }
  }
  if (data.colors) optimized.col = data.colors
  if (data.alphaValues) optimized.alp = data.alphaValues
  if (data.settings) optimized.s = data.settings
  if (data.currentFrame !== undefined) optimized.fr = data.currentFrame
  if (data.timelapse) optimized.tl = data.timelapse

  return optimized
}

export function unoptimizeShareData(optimized) {
  const data = {
    animations: optimized.a.map((anim) => ({
      data: anim.d,
      trialName: anim.n,
      fileName: anim.f,
      offset: {
        x: anim.o[0] || 0,
        y: anim.o[1] || 0,
        z: anim.o[2] || 0,
      },
    })),
  }

  if (optimized.c) {
    data.camera = {
      position: { x: optimized.c.p[0], y: optimized.c.p[1], z: optimized.c.p[2] },
      target: { x: optimized.c.t[0], y: optimized.c.t[1], z: optimized.c.t[2] },
    }
  }
  if (optimized.col) data.colors = optimized.col
  if (optimized.alp) data.alphaValues = optimized.alp
  if (optimized.s) data.settings = optimized.s
  if (optimized.fr !== undefined) data.currentFrame = optimized.fr
  if (optimized.tl) data.timelapse = optimized.tl

  return data
}

export function lzCompress(str) {
  const dict = {}
  const data = (str + '').split('')
  const out = []
  let currChar
  let phrase = data[0]
  let code = 256

  for (let i = 1; i < data.length; i++) {
    currChar = data[i]
    if (dict[phrase + currChar] != null) {
      phrase += currChar
    } else {
      out.push(phrase.length > 1 ? dict[phrase] : phrase.charCodeAt(0))
      dict[phrase + currChar] = code
      code++
      phrase = currChar
    }
  }
  out.push(phrase.length > 1 ? dict[phrase] : phrase.charCodeAt(0))

  return btoa(encodeURIComponent(JSON.stringify(out)))
}

export function lzDecompress(compressed) {
  const out = JSON.parse(decodeURIComponent(atob(compressed)))
  const dict = {}
  const data = []
  let currChar = String.fromCharCode(out[0])
  let oldPhrase = currChar
  data.push(currChar)
  let code = 256
  let phrase

  for (let i = 1; i < out.length; i++) {
    const currCode = out[i]
    if (currCode < 256) {
      phrase = String.fromCharCode(currCode)
    } else {
      phrase = dict[currCode] ? dict[currCode] : oldPhrase + currChar
    }
    data.push(phrase)
    currChar = phrase.charAt(0)
    dict[code] = oldPhrase + currChar
    code++
    oldPhrase = phrase
  }
  return data.join('')
}

export function compressShareData(data) {
  try {
    const optimizedData = optimizeShareData(data)
    const jsonString = JSON.stringify(optimizedData)
    return lzCompress(jsonString)
  } catch (error) {
    console.error('Error compressing share data:', error)
    throw new Error('Failed to compress data for sharing')
  }
}

export function decompressShareData(compressed) {
  try {
    const jsonString = lzDecompress(compressed)
    const optimizedData = JSON.parse(jsonString)
    return unoptimizeShareData(optimizedData)
  } catch (error) {
    console.error('Error decompressing share data:', error)
    try {
      const jsonString = decodeURIComponent(atob(compressed))
      return JSON.parse(jsonString)
    } catch (fallbackError) {
      console.error('Fallback decompression also failed:', fallbackError)
      throw new Error('Invalid share data')
    }
  }
}
