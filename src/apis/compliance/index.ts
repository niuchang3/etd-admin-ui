import request from '@/utils/Request'
import type { ResultModel } from '@/apis/types'
import type {
  AppAdsTxtProbeVO,
  ComplianceCatalogVO,
  EngineStatusVO,
  PolicySourceCheckResultItem,
  PolicySourceItem,
  RuleCatalogItem,
  ScanHistoryItem,
  ScanReportVO,
  ScanRequestDTO,
  SdkCatalogItem,
  UnknownSdkStatItem,
} from './type'

const COMPLIANCE_API = '/compliance/api/v1/compliance'

export const runComplianceScan = async (data: ScanRequestDTO, locale = 'zh') => {
  return await request.post<ResultModel<ScanReportVO>>({
    url: `${COMPLIANCE_API}/scans`,
    data,
    headers: { 'Accept-Language': locale },
  })
}

export const probeAppAdsTxt = async (domain: string, expectedAdDomains: string[]) => {
  return await request.post<ResultModel<AppAdsTxtProbeVO>>({
    url: `${COMPLIANCE_API}/probes/app-ads-txt`,
    data: { domain, expectedAdDomains },
  })
}

export const getComplianceEngineStatus = async () => {
  return await request.get<ResultModel<EngineStatusVO>>({
    url: `${COMPLIANCE_API}/engine/status`,
  })
}

export const reloadComplianceEngine = async () => {
  return await request.post<ResultModel<EngineStatusVO>>({
    url: `${COMPLIANCE_API}/engine/reload`,
  })
}

export const getComplianceSdks = async () => {
  return await request.get<ResultModel<SdkCatalogItem[]>>({
    url: `${COMPLIANCE_API}/sdks`,
  })
}

export const getComplianceCatalog = async (platform = 'all', locale = 'zh') => {
  return await request.get<ResultModel<ComplianceCatalogVO>>({
    url: `${COMPLIANCE_API}/catalog`,
    params: { platform },
    headers: { 'Accept-Language': locale },
  })
}

export const getComplianceRules = async (locale = 'zh') => {
  return await request.get<ResultModel<RuleCatalogItem[]>>({
    url: `${COMPLIANCE_API}/rules`,
    headers: { 'Accept-Language': locale },
  })
}

export const getUnknownSdkStats = async (limit = 50) => {
  return await request.get<ResultModel<UnknownSdkStatItem[]>>({
    url: `${COMPLIANCE_API}/unknown-sdks`,
    params: { limit },
  })
}

export const getComplianceScanHistory = async (appIdentifier?: string, limit = 50) => {
  return await request.get<ResultModel<ScanHistoryItem[]>>({
    url: `${COMPLIANCE_API}/scans/history`,
    params: { appIdentifier: appIdentifier || undefined, limit },
  })
}

export const getCompliancePolicySources = async () => {
  return await request.get<ResultModel<PolicySourceItem[]>>({
    url: `${COMPLIANCE_API}/policy-sources`,
  })
}

export const triggerPolicySourcesCheck = async () => {
  return await request.post<ResultModel<PolicySourceCheckResultItem[]>>({
    url: `${COMPLIANCE_API}/policy-sources/check`,
  })
}
