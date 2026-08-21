import api from './axiosClient';

export const getEvidence = () =>
  api.get('/evidence');

export const getEvidenceById = (evidenceId) =>
  api.get(`/evidence/${evidenceId}`);

export const verifyEvidence = (evidenceId) =>
  api.post(`/evidence/${evidenceId}/verify`);

export const createEvidence = (data) =>
  api.post('/evidence', data);

export const uploadEvidence = (formData) =>
  api.post('/evidence/upload', formData, {
    headers: {
      'Content-Type': 'multipart/form-data',
    },
  });

export const getEvidenceAudit = (evidenceId) =>
  api.get(`/evidence/${evidenceId}/audit`);
export const getMasterAudit = () =>
  api.get("/evidence/audit/all");
export const downloadEvidenceAuditReport = (
  evidenceId,
  password
) =>
  api.post(
    `/evidence/${evidenceId}/audit-report`,
    {
      password,
    },
    {
      responseType: "blob",
    }
  );
