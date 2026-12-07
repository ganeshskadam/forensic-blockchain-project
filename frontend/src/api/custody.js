import api from './axiosClient';

export const getCustodyHistory = (evidenceId) =>
  api.get(`/custody/${encodeURIComponent(evidenceId)}`);

export const addCustodyEvent = (evidenceId, data) => {

  if (!data.request_id) {
    throw new Error("Custody request ID is required");
  }

  return api.post(
    `/custody/${encodeURIComponent(evidenceId)}`,
    data
  );

};

export const verifyCustody = (evidenceId) =>
  api.post(`/custody/${encodeURIComponent(evidenceId)}/verify`);
