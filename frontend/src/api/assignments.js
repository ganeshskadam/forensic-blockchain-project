import api from './axiosClient';

export const assignCase = (caseId, userId) =>
  api.post(`/case-assignments/${caseId}`, {
    user_id: userId,
  });

export const getCaseAssignments = (caseId) =>
  api.get(`/case-assignments/${caseId}`);
