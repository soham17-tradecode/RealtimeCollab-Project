import axios from "axios";

export const refreshAccessToken = async () => {
  const host = window.location.hostname || "localhost";
  const response = await axios.post(
    `${window.location.protocol}//${host}:8081/refresh`,
    {},
    { withCredentials: true },
  );
  return response.data;
};
