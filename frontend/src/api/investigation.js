import api from './axiosClient';

export const getInvestigationReport = (evidenceId) =>
  api.get(`/investigation/${encodeURIComponent(evidenceId)}`);
