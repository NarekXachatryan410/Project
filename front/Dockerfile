FROM node:20-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
ARG VITE_BASE=http://localhost:4002
ARG VITE_SOCKET_URL=http://localhost:4010
ARG VITE_DEFAULT_PIC=https://thumbs.dreamstime.com/b/default-avatar-profile-icon-social-media-user-vector-image-icon-default-avatar-profile-icon-social-media-user-vector-image-209162840.jpg
ENV VITE_BASE=$VITE_BASE
ENV VITE_SOCKET_URL=$VITE_SOCKET_URL
ENV VITE_DEFAULT_PIC=$VITE_DEFAULT_PIC
RUN npm run build

FROM nginx:1.27-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
