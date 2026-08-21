import api from './axiosClient';

export const getUsers = () =>
  api.get('/auth/users');
