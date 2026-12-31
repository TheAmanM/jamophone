import { useEffect, useState } from 'react'

// Browsers may expose sink selection on media elements only. The editor
// needs AudioContext support and an already-authorized device with a label.
type Routable = AudioContext & { setSinkId?: (id: string) => Promise<void> }
export function useOutputs(enabled: boolean) {
  const [outputs, setOutputs] = useState<MediaDeviceInfo[]>()
  useEffect(() => {
    if (!enabled) {
      setOutputs(undefined)
      return
    }
    const devices = navigator.mediaDevices
    if (!devices?.enumerateDevices || typeof AudioContext === 'undefined' ||
        typeof (AudioContext.prototype as Routable).setSinkId !== 'function') {
      setOutputs([])
      return
    }
    let revision = 0
    async function refresh() {
      const request = ++revision
      const list = await devices.enumerateDevices().catch(() => [])
      if (revision === request) setOutputs(list.filter(d =>
        d.kind === 'audiooutput' && d.deviceId && d.deviceId !== 'default' && d.label))
    }
    void refresh()
    devices.addEventListener('devicechange', refresh)
    return () => {
      revision++
      devices.removeEventListener('devicechange', refresh)
    }
  }, [enabled])
  return outputs
}

export async function routeOutput(audio: Routable, id: string) {
  if (!audio.setSinkId) return id === ''
  try {
    await audio.setSinkId(id)
    return true
  } catch {
    return false
  }
}
