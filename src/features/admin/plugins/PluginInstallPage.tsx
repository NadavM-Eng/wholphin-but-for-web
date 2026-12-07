// Route page of a catalogue package (/admin/plugins/catalog/:packageGuid): the same plugin page, with Install.
import { useParams } from 'react-router'
import { PluginDetail } from './PluginDetail'

export default function PluginInstallPage() {
  const { packageGuid = '' } = useParams()
  return <PluginDetail id={packageGuid} />
}
