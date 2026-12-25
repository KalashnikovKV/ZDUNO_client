import { configureStore } from '@reduxjs/toolkit';
import { quizApi } from './api/quizApi';

export const makeStore = () =>
  configureStore({
    reducer: { [quizApi.reducerPath]: quizApi.reducer },
    middleware: (getDefault) => getDefault().concat(quizApi.middleware),
  });

export type AppStore = ReturnType<typeof makeStore>;
export type AppDispatch = AppStore['dispatch'];
export type RootState = ReturnType<AppStore['getState']>;
