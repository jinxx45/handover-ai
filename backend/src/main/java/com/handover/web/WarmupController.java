package com.handover.web;

import java.util.Map;

import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

import com.handover.agent.AgentClient;

/**
 * Called by the UI as soon as someone opens the app. On free hosting the agent sleeps when idle;
 * this starts waking it in the background so it is ready by the time a case needs it.
 */
@RestController
public class WarmupController {

    private final AgentClient agent;

    public WarmupController(AgentClient agent) {
        this.agent = agent;
    }

    @GetMapping("/v1/warmup")
    public ResponseEntity<Map<String, String>> warmup() {
        agent.wakeInBackground();
        return ResponseEntity.accepted().body(Map.of("status", "waking"));
    }
}
