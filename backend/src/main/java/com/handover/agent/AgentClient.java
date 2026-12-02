package com.handover.agent;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;

/** Thin HTTP client for the LangGraph agent service. */
@Component
public class AgentClient {

    private static final Logger log = LoggerFactory.getLogger(AgentClient.class);
    /** Free hosting puts the agent to sleep after ~15 idle minutes; waking it takes up to about a minute. */
    private static final long WAKE_BUDGET_MS = 100_000;
    private static final long AWAKE_FOR_MS = 5 * 60_000;

    private final RestClient client;
    private volatile long lastSeenAwake = 0;

    public AgentClient(RestClient agentRestClient) {
        this.client = agentRestClient;
    }

    public AgentDtos.RunResponse start(AgentDtos.StartRun request) {
        return post("/runs", request, AgentDtos.RunResponse.class);
    }

    public AgentDtos.RunResponse answer(String runId, String answer) {
        return post("/runs/" + runId + "/answer", new AgentDtos.AnswerRequest(answer), AgentDtos.RunResponse.class);
    }

    public AgentDtos.RunResponse finish(String runId) {
        return post("/runs/" + runId + "/finish", null, AgentDtos.RunResponse.class);
    }

    public AgentDtos.RunResponse updateItems(String runId, AgentDtos.UpdateItems request) {
        return post("/runs/" + runId + "/items", request, AgentDtos.RunResponse.class);
    }

    public com.fasterxml.jackson.databind.JsonNode skills(AgentDtos.SkillsRequest request) {
        return post("/skills", request, com.fasterxml.jackson.databind.JsonNode.class);
    }

    public com.fasterxml.jackson.databind.JsonNode onboarding(AgentDtos.OnboardingRequest request) {
        return post("/onboarding", request, com.fasterxml.jackson.databind.JsonNode.class);
    }

    public AgentDtos.AskResponse ask(AgentDtos.AskRequest request) {
        return post("/ask", request, AgentDtos.AskResponse.class);
    }

    /** True once /health answers with the agent's own JSON, not a hosting "starting up" page. */
    private boolean healthy() {
        try {
            String body = client.get().uri("/health").retrieve().body(String.class);
            return body != null && body.contains("\"status\"") && body.contains("ok");
        } catch (RestClientException e) {
            return false;
        }
    }

    /** Waits for a sleeping agent to start, so the first call after a quiet spell doesn't fail. */
    public void wake() {
        if (System.currentTimeMillis() - lastSeenAwake < AWAKE_FOR_MS) {
            return;
        }
        long deadline = System.currentTimeMillis() + WAKE_BUDGET_MS;
        while (true) {
            if (healthy()) {
                lastSeenAwake = System.currentTimeMillis();
                return;
            }
            if (System.currentTimeMillis() > deadline) {
                log.warn("Agent did not wake within {} ms", WAKE_BUDGET_MS);
                return;
            }
            try {
                Thread.sleep(3_000);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                return;
            }
        }
    }

    /** Starts waking the agent without waiting, e.g. when someone opens the app. */
    public void wakeInBackground() {
        if (System.currentTimeMillis() - lastSeenAwake < AWAKE_FOR_MS) {
            return;
        }
        Thread.ofVirtual().start(this::wake);
    }

    private <T> T post(String path, Object body, Class<T> type) {
        wake();
        try {
            RestClient.RequestBodySpec spec = client.post().uri(path).contentType(MediaType.APPLICATION_JSON);
            if (body != null) {
                spec.body(body);
            }
            T result = spec.retrieve().body(type);
            if (result == null) {
                throw new AgentUnavailableException("Agent returned an empty response for " + path, null);
            }
            lastSeenAwake = System.currentTimeMillis();
            return result;
        } catch (RestClientException e) {
            lastSeenAwake = 0;
            throw new AgentUnavailableException("Agent call failed for " + path + ": " + e.getMessage(), e);
        }
    }
}
