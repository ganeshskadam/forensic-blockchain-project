import api from './axiosClient';

export const getCases = () =>
  api.get('/cases');

export const getCase = (caseId) =>
  api.get(`/cases/${caseId}`);

export const createCase = (data) =>
  api.post('/cases', data);
