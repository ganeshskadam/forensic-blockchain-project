import api from './axiosClient';

export const getCustodyHistory = (evidenceId) =>
  api.get(`/custody/${evidenceId}`);

export const addCustodyEvent = (evidenceId, data) =>
  api.post(`/custody/${evidenceId}`, data);

export const verifyCustody = (evidenceId) =>
  api.post(`/custody/${evidenceId}/verify`);
